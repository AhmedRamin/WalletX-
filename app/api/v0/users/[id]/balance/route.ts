import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { logRequest } from "@/lib/sentinel";
import type { AppUser } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * LEGACY endpoint (v0) — DELIBERATELY INSECURE, DEMO ONLY.
 *
 * The caller must be logged in (authenticated), but there is no check that
 * the requested record belongs to the caller. Any signed-in account can read
 * any other account's balance: an IDOR / BOLA (Broken Object Level
 * Authorization) flaw. Sentinel watches this path and raises a CRITICAL
 * alert, and the admin console shows the data leak.
 *
 * Do NOT copy this pattern into a real service.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const guard = await requireUser(request);
  if (guard.error) return guard.error;
  const user = guard.user;
  const ip = getClientIp(request);
  const targetId = Number(id);

  if (!Number.isInteger(targetId)) {
    return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
  }

  // VULNERABILITY (intentional, demo only): missing ownership check — IDOR/BOLA
  const db = await getDb();
  const target = await db.collection<AppUser>("users").findOne({ id: targetId });
  const status = target ? 200 : 404;

  await logRequest({
    actor: { id: user.id, username: user.username, role: user.role },
    actorIp: ip,
    endpoint: `/api/v0/users/${id}/balance`,
    method: "GET",
    status,
  });

  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({
    user_id: target.id,
    username: target.username,
    balance: target.balance,
    currency: "BDT",
    warning: "IDOR/BOLA DEMO — this response should have been forbidden (compare /api/v1)",
  });
}
