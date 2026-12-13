import { NextResponse } from "next/server";
import { getClientIp, verifyPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import { logRequest } from "@/lib/sentinel";
import type { AppUser } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Passwords that are wrong for every seeded account, on purpose. */
const WRONG_PASSWORDS = [
  "123456",
  "password",
  "qwerty",
  "111111",
  "letmein",
  "000000",
  "walletx",
  "abc123",
  "iloveyou",
  "monkey",
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Attacker-only brute-force simulator.
 * Each attempt performs a real bcrypt check against the target's stored hash,
 * then records the failed credential check through Sentinel (status 401 +
 * loginFailure). Five failures in five minutes auto-block the acting account.
 */
export async function POST(request: Request) {
  const guard = await requireRole("attacker", request);
  if (guard.error) return guard.error;
  const attacker = guard.user;
  const ip = getClientIp(request);

  let targetUsername = "";
  let count = 8;
  try {
    const body = (await request.json()) as { targetUsername?: unknown; attempts?: unknown };
    targetUsername = String(body.targetUsername ?? "").trim();
    const requested = Number(body.attempts);
    if (Number.isFinite(requested)) count = Math.max(1, Math.min(10, Math.round(requested)));
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!targetUsername) {
    return NextResponse.json({ error: "targetUsername is required." }, { status: 400 });
  }

  const db = await getDb();
  const target = await db.collection<AppUser>("users").findOne({ username: targetUsername });
  if (!target) {
    return NextResponse.json({ error: "Target user not found." }, { status: 404 });
  }

  const attempts: { attempt: number; username: string; password: string; status: number }[] = [];

  for (let i = 0; i < count; i += 1) {
    const password = WRONG_PASSWORDS[i % WRONG_PASSWORDS.length];
    const passwordOk = await verifyPassword(password, target.passwordHash);
    const status = passwordOk ? 200 : 401;

    await logRequest({
      actor: { id: attacker.id, username: attacker.username, role: attacker.role },
      attemptedUsername: targetUsername,
      actorIp: ip,
      endpoint: "/api/attack/brute-force",
      method: "POST",
      status,
      loginFailure: status === 401,
    });

    attempts.push({ attempt: i + 1, username: targetUsername, password, status });
    await sleep(90);
  }

  const fresh = await db.collection<AppUser>("users").findOne({ id: attacker.id });
  const failed = attempts.filter((attempt) => attempt.status === 401).length;

  return NextResponse.json({
    ok: true,
    mode: "brute-force",
    target: targetUsername,
    attempts_fired: attempts.length,
    failed_logins: failed,
    actor_now_blocked: Boolean(fresh?.isBlocked),
    block_reason: fresh?.blockedReason ?? null,
    results: attempts,
  });
}
