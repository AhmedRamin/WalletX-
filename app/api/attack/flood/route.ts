import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/auth";
import { requireRole } from "@/lib/guard";
import { logRequest } from "@/lib/sentinel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * One flood request. The attacker console fires this endpoint in a rapid
 * burst; each call is a real request, recorded by Sentinel, and counts toward
 * the 25-requests-in-10-seconds flood rule and its auto-block.
 */
export async function POST(request: Request) {
  const guard = await requireRole("attacker", request);
  if (guard.error) return guard.error;
  const attacker = guard.user;

  await logRequest({
    actor: { id: attacker.id, username: attacker.username, role: attacker.role },
    actorIp: getClientIp(request),
    endpoint: "/api/attack/flood",
    method: "POST",
    status: 200,
  });

  return NextResponse.json({
    ok: true,
    message: "request accepted",
    seq: Date.now(),
  });
}
