import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import type { Alert, AppUser, RequestLog } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await requireRole("admin", request);
  if (guard.error) return guard.error;

  const db = await getDb();
  const requests = db.collection<RequestLog>("requests");
  const alerts = db.collection<Alert>("alerts");
  const oneMinuteAgo = new Date(Date.now() - 60_000);

  const [
    totalAttacks,
    blockedAttacks,
    totalRequests,
    lastMinute,
    accountsBlocked,
    idor,
    bruteForce,
    flood,
    totalAlerts,
  ] = await Promise.all([
    requests.countDocuments({ isAttack: true }),
    requests.countDocuments({ isAttack: true, blocked: true }),
    requests.countDocuments({}),
    requests.countDocuments({ createdAt: { $gte: oneMinuteAgo } }),
    db.collection<AppUser>("users").countDocuments({ isBlocked: true }),
    requests.countDocuments({ isAttack: true, attackType: "IDOR" }),
    requests.countDocuments({ isAttack: true, attackType: "BRUTE_FORCE" }),
    requests.countDocuments({ isAttack: true, attackType: "FLOOD" }),
    alerts.countDocuments({}),
  ]);

  const detectionRate =
    totalRequests > 0 ? Math.round((totalAttacks / totalRequests) * 1000) / 10 : 0;

  return NextResponse.json({
    totalAttacks,
    blockedAttacks,
    allowedAttacks: totalAttacks - blockedAttacks,
    accountsBlocked,
    detectionRate,
    requestsLastMinute: lastMinute,
    totalRequests,
    totalAlerts,
    byType: { IDOR: idor, BRUTE_FORCE: bruteForce, FLOOD: flood },
    generatedAt: new Date().toISOString(),
  });
}
