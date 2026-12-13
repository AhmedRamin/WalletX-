import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { logRequest } from "@/lib/sentinel";
import type { AppUser } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * SECURE comparison endpoint (v1).
 * Enforces object-level authorization: a caller may only read their own
 * balance. Cross-account attempts get 403 + a blocked IDOR alert.
 * Compare with /api/v0/... which is deliberately vulnerable.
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

  // The ownership check — exactly the line the v0 endpoint is missing.
  if (targetId !== user.id) {
    await logRequest({
      actor: { id: user.id, username: user.username, role: user.role },
      actorIp: ip,
      endpoint: `/api/v1/users/${id}/balance`,
      method: "GET",
      status: 403,
      blocked: true,
    });
    return NextResponse.json(
      {
        error: "forbidden",
        message: "You may only read your own balance.",
        blocked: true,
      },
      { status: 403 },
    );
  }

  const db = await getDb();
  const target = await db.collection<AppUser>("users").findOne({ id: targetId });
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  await logRequest({
    actor: { id: user.id, username: user.username, role: user.role },
    actorIp: ip,
    endpoint: `/api/v1/users/${id}/balance`,
    method: "GET",
    status: 200,
  });

  return NextResponse.json({
    user_id: target.id,
    username: target.username,
    balance: target.balance,
    currency: "BDT",
  });
}
