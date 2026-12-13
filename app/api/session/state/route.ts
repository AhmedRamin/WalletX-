import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Internal session-state endpoint used by middleware (Edge cannot read
 * MongoDB directly) and by client panels to detect a block mid-session.
 * Deliberately does not write to the requests collection.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    role: user.role,
    username: user.username,
    blocked: user.isBlocked,
    reason: user.blockedReason,
  });
}
