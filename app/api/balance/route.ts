import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/auth";
import { requireUser } from "@/lib/guard";
import { logRequest } from "@/lib/sentinel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Own balance only — the session decides whose balance is returned. */
export async function GET(request: Request) {
  const guard = await requireUser(request);
  if (guard.error) return guard.error;
  const user = guard.user;

  await logRequest({
    actor: { id: user.id, username: user.username, role: user.role },
    actorIp: getClientIp(request),
    endpoint: "/api/balance",
    method: "GET",
    status: 200,
  });

  return NextResponse.json({
    user_id: user.id,
    username: user.username,
    balance: user.balance,
    currency: "BDT",
  });
}
