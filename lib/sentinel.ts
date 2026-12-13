import { getDb } from "./db";
import type {
  Alert,
  AlertType,
  AppUser,
  AttackType,
  BlockEntry,
  RequestLog,
  Severity,
} from "./types";

/**
 * ============================================================================
 * WalletX Sentinel — rule-based detection engine
 * ============================================================================
 *
 * The original API-Sentinel teammate project trained an ML classifier on
 * request features. This Next.js demo keeps the same *shape* (ingest every
 * request -> classify -> alert -> act) with three readable rules, so the
 * behaviour can be explained on a projector:
 *
 *   IDOR         a logged-in caller reads a balance that is not their own
 *                (matches /api/v0/... and /api/v1/... on purpose)
 *   BRUTE_FORCE  5+ failed logins for the same username or IP in 5 minutes
 *   FLOOD        25+ requests from the same account in 10 seconds
 *   AUTO_BLOCK   the sentinel itself blocked an account (CRITICAL alert)
 *
 * Every logged request also becomes a row in `requests`, which is what the
 * admin console aggregates. Blocking is never done here by "refusing" the
 * request — the guard (lib/guard.ts) is the enforcement point; this engine
 * only decides that an account should be blocked.
 *
 * Race safety: alert inserts rely on a unique index over
 * (type, actorUsername, blocked, timeBucket), and auto-blocking uses one
 * atomic findOneAndUpdate({ isBlocked: { $ne: true } }), so a burst of 30
 * parallel flood requests produces exactly one AUTO_BLOCK audit entry.
 */

const ALERT_DEDUPE_MS = 15_000; // collapse alert spam inside one 15s bucket

const IDOR_WINDOW_MS = 10 * 60 * 1000;
const IDOR_BLOCK_LIMIT = 3;

const BRUTE_WINDOW_MS = 5 * 60 * 1000;
const BRUTE_LIMIT = 5;

const FLOOD_WINDOW_MS = 10 * 1000;
const FLOOD_LIMIT = 25;

export type LogActor = { id: number; username: string; role: string };

export type LogInput = {
  /** Logged-in caller, when the request was authenticated. */
  actor: LogActor | null;
  /** For login attempts: the account being tried (may differ from the actor). */
  attemptedUsername?: string;
  actorIp: string;
  endpoint: string;
  method: string;
  status: number;
  /** Marks a failed credential check so the brute-force rule can count it. */
  loginFailure?: boolean;
  /** True when the endpoint refused the request (401/403). */
  blocked?: boolean;
};

type Detection = {
  type: AttackType;
  severity: Severity;
  detail: string;
  blocked: boolean;
};

function cleanEndpoint(endpoint: string): string {
  return endpoint.split("?")[0];
}

function severityFor(type: AlertType): Severity {
  if (type === "IDOR" || type === "AUTO_BLOCK") return "CRITICAL";
  if (type === "BRUTE_FORCE") return "HIGH";
  return "MEDIUM";
}

/** Insert an alert, collapsing duplicates inside the same 15-second bucket. */
async function raiseAlert(alert: Omit<Alert, "_id">): Promise<void> {
  const db = await getDb();
  const timeBucket = Math.floor(Date.now() / ALERT_DEDUPE_MS);
  try {
    await db.collection<Alert>("alerts").insertOne({ ...alert, timeBucket });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) {
      console.error("[sentinel] alert insert failed:", error);
    }
  }
}

/**
 * Rule 1 — IDOR / BOLA.
 * Any authenticated caller asking for a balance that is not their own.
 * Both the legacy v0 endpoint (which leaks) and the secure v1 endpoint (which
 * refuses) produce an alert, so the admin feed shows allowed vs blocked.
 */
async function detectIdor(input: LogInput, endpoint: string): Promise<Detection | null> {
  const match = endpoint.match(/^\/api\/v[01]\/users\/(\d+)\/balance\/?$/);
  if (!match || !input.actor) return null;

  const targetId = Number(match[1]);
  if (!Number.isFinite(targetId) || targetId === input.actor.id) return null;

  const secure = endpoint.startsWith("/api/v1/");
  const db = await getDb();
  const target = await db.collection("users").findOne({ id: targetId });
  const targetUsername = (target?.username as string | undefined) ?? `user ${targetId}`;
  const targetBalance = typeof target?.balance === "number" ? target.balance : null;

  const detail = secure
    ? `${input.actor.username} (id ${input.actor.id}) tried to read ${targetUsername}'s balance (id ${targetId}) — refused by /api/v1 (403)`
    : `${input.actor.username} (id ${input.actor.id}) READ ${targetUsername}'s balance (id ${targetId})` +
      (targetBalance !== null ? ` — ৳${targetBalance} leaked via /api/v0` : " — leaked via /api/v0");

  return { type: "IDOR", severity: severityFor("IDOR"), detail, blocked: secure };
}

/**
 * Rule 2 — brute force.
 * Count failed credential checks for the same attempted username (or IP) in
 * the last 5 minutes. The current row is already stored, so no +1 fudge.
 */
async function detectBruteForce(input: LogInput): Promise<Detection | null> {
  if (!input.loginFailure) return null;

  const username = input.attemptedUsername ?? input.actor?.username ?? "unknown";
  const db = await getDb();
  const since = new Date(Date.now() - BRUTE_WINDOW_MS);

  const count = await db.collection<RequestLog>("requests").countDocuments({
    status: 401,
    createdAt: { $gte: since },
    $or: [{ attemptedUsername: username }, { actorIp: input.actorIp }],
  });

  if (count < BRUTE_LIMIT) return null;

  return {
    type: "BRUTE_FORCE",
    severity: severityFor("BRUTE_FORCE"),
    detail: `${count} failed login attempts against "${username}" from ${input.actorIp} within 5 minutes`,
    blocked: false,
  };
}

/**
 * Rule 3 — request flood.
 * 25+ requests from one account (or one IP for anonymous traffic) in 10s.
 */
async function detectFlood(input: LogInput, endpoint: string): Promise<Detection | null> {
  const db = await getDb();
  const since = new Date(Date.now() - FLOOD_WINDOW_MS);
  const actorUsername = input.actor?.username ?? "anonymous";

  const filter = input.actor
    ? { actorUsername, createdAt: { $gte: since } }
    : { actorIp: input.actorIp, actorUsername, createdAt: { $gte: since } };

  const count = await db.collection<RequestLog>("requests").countDocuments(filter);
  if (count < FLOOD_LIMIT) return null;

  return {
    type: "FLOOD",
    severity: severityFor("FLOOD"),
    detail: `${count} requests in under 10 seconds from ${actorUsername} (last: ${endpoint})`,
    blocked: false,
  };
}

/** Atomic block + audit trail. Returns true only for the winner of the race. */
async function autoBlock(
  username: string,
  reason: string,
  input: LogInput,
  endpoint: string,
): Promise<boolean> {
  const db = await getDb();
  const now = new Date();

  const updated = await db.collection("users").findOneAndUpdate(
    { username, isBlocked: { $ne: true } },
    { $set: { isBlocked: true, blockedAt: now, blockedReason: reason, blockedBy: "auto" } },
    { returnDocument: "after" },
  );

  // Lost the race (or already blocked): do not duplicate the audit entry.
  if (!updated) return false;

  const entry: BlockEntry = {
    username,
    action: "block",
    reason,
    by: "sentinel",
    source: "auto",
    createdAt: now,
  };
  await db.collection<BlockEntry>("blocks").insertOne(entry);

  await raiseAlert({
    type: "AUTO_BLOCK",
    severity: severityFor("AUTO_BLOCK"),
    actorUsername: username,
    actorIp: input.actorIp,
    endpoint,
    method: input.method,
    detail: `AUTO_BLOCK — Sentinel blocked "${username}" automatically. ${reason}`,
    blocked: true,
    createdAt: now,
  });

  return true;
}

/**
 * Threshold rules that turn repeated detections into a block.
 *   IDOR        3 requests in 10 min  -> block the acting account
 *   BRUTE_FORCE 5 failed logins in 5m -> block the actor, or the targeted
 *                                       account for an anonymous lockout
 *   FLOOD       25 requests in 10s    -> block the acting account
 */
async function evaluateAutoBlock(
  input: LogInput,
  endpoint: string,
  detected: Set<AttackType>,
): Promise<void> {
  // Admins are never auto-blocked: the monitoring console polls a lot and
  // locking the operator out of the console would be an own goal.
  if (input.actor?.role === "admin") return;

  // Only evaluate a rule when its detector actually fired for THIS request.
  // Otherwise a normal login would re-run the IDOR count over old history and
  // instantly re-block an account that an admin just unblocked.
  if (detected.size === 0) return;

  const db = await getDb();
  const requests = db.collection<RequestLog>("requests");
  const users = db.collection<AppUser>("users");
  const now = Date.now();

  // An unblock resets the counters: only activity after the most recent
  // unblock counts toward a new auto-block. This keeps the demo repeatable.
  async function windowStart(username: string | null, spanMs: number): Promise<Date> {
    let floor = 0;
    if (username) {
      const user = await users.findOne({ username });
      if (user?.lastUnblockedAt) floor = new Date(user.lastUnblockedAt).getTime();
    }
    return new Date(Math.max(now - spanMs, floor));
  }

  let username: string | null = null;
  let reason = "";

  if (detected.has("FLOOD") && input.actor) {
    const since = await windowStart(input.actor.username, FLOOD_WINDOW_MS);
    const floodCount = await requests.countDocuments({
      actorUsername: input.actor.username,
      createdAt: { $gte: since },
    });
    if (floodCount >= FLOOD_LIMIT) {
      username = input.actor.username;
      reason = `${floodCount} requests within 10 seconds (flood)`;
    }
  }

  if (!username && detected.has("IDOR") && input.actor) {
    const since = await windowStart(input.actor.username, IDOR_WINDOW_MS);
    const idorCount = await requests.countDocuments({
      actorUsername: input.actor.username,
      attackType: "IDOR",
      createdAt: { $gte: since },
    });
    if (idorCount >= IDOR_BLOCK_LIMIT) {
      username = input.actor.username;
      reason = `${idorCount} IDOR attempts within 10 minutes`;
    }
  }

  if (!username && detected.has("BRUTE_FORCE") && input.loginFailure) {
    const target = input.attemptedUsername ?? input.actor?.username ?? null;
    const blockUsername = input.actor?.username ?? target;
    const since = await windowStart(blockUsername, BRUTE_WINDOW_MS);
    const bruteCount = await requests.countDocuments({
      status: 401,
      createdAt: { $gte: since },
      ...(target
        ? { $or: [{ attemptedUsername: target }, { actorIp: input.actorIp }] }
        : { actorIp: input.actorIp }),
    });

    if (bruteCount >= BRUTE_LIMIT) {
      // An authenticated attacker gets locked out; an anonymous login-page
      // attack locks the targeted account (classic account lockout).
      username = blockUsername;
      reason = `${bruteCount} failed login attempts within 5 minutes (brute force)` +
        (input.actor && target ? ` against "${target}"` : "");
    }
  }

  if (!username) return;

  const blocked = await autoBlock(
    username,
    `Auto-block: ${reason}`,
    input,
    endpoint,
  );
  if (blocked) {
    console.warn(`[sentinel] AUTO_BLOCK ${username} — ${reason}`);
  }
}

/**
 * Public entry point. Every API route calls this exactly once.
 *
 * Order matters for a correct flood count: the raw row is written FIRST so
 * parallel burst requests are all visible to the 10-second window query, then
 * the rules run over history that already includes this request.
 */
export async function logRequest(input: LogInput): Promise<void> {
  const db = await getDb();
  const endpoint = cleanEndpoint(input.endpoint);
  const actorUsername = input.actor?.username ?? input.attemptedUsername ?? "anonymous";
  const createdAt = new Date();

  const row: RequestLog = {
    actorUsername,
    ...(input.attemptedUsername ? { attemptedUsername: input.attemptedUsername } : {}),
    actorIp: input.actorIp,
    endpoint,
    method: input.method,
    status: input.status,
    isAttack: false,
    attackType: null,
    blocked: Boolean(input.blocked),
    createdAt,
  };

  try {
    const inserted = await db.collection<RequestLog>("requests").insertOne(row);

    let detections: Detection[] = [];
    try {
      const results = await Promise.all([
        detectIdor(input, endpoint),
        detectBruteForce(input),
        detectFlood(input, endpoint),
      ]);
      detections = results.filter((result): result is Detection => result !== null);
    } catch (error) {
      // Monitoring must never take the wallet API down.
      console.error("[sentinel] detection failed:", error);
    }

    if (detections.length > 0) {
      const primary = detections[0];
      await db.collection<RequestLog>("requests").updateOne(
        { _id: inserted.insertedId },
        { $set: { isAttack: true, attackType: primary.type } },
      );
      row.isAttack = true;
      row.attackType = primary.type;

      for (const detection of detections) {
        await raiseAlert({
          type: detection.type,
          severity: detection.severity,
          actorUsername,
          actorIp: input.actorIp,
          endpoint,
          method: input.method,
          detail: detection.detail,
          blocked: detection.blocked || Boolean(input.blocked),
          createdAt,
        });
      }
    }

    await evaluateAutoBlock(
      input,
      endpoint,
      new Set(detections.map((detection) => detection.type)),
    );
  } catch (error) {
    console.error("[sentinel] request logging failed:", error);
  }
}

/**
 * A request from an account that is already blocked. Recorded directly (no
 * detection, no auto-block) so blocked traffic is visible in the admin view
 * without feeding the rules that could loop.
 */
export async function logBlockedAttempt(input: {
  actor: { id: number; username: string; role: string };
  actorIp: string;
  endpoint: string;
  method: string;
}): Promise<void> {
  try {
    const db = await getDb();
    await db.collection<RequestLog>("requests").insertOne({
      actorUsername: input.actor.username,
      actorIp: input.actorIp,
      endpoint: cleanEndpoint(input.endpoint),
      method: input.method,
      status: 403,
      isAttack: true,
      attackType: null,
      blocked: true,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("[sentinel] blocked-attempt log failed:", error);
  }
}
