import { NextResponse } from "next/server";
import { getClientIp, getCurrentUser, type SessionUser } from "./auth";
import { logBlockedAttempt } from "./sentinel";
import type { Role } from "./types";

export type Guard =
  | { user: SessionUser; error: null }
  | { user: null; error: NextResponse };

function blockedResponse(reason: string | null) {
  return NextResponse.json(
    {
      error: "account_blocked",
      message: `This account is blocked by Sentinel.${reason ? ` Reason: ${reason}` : ""}`,
    },
    { status: 403 },
  );
}

/**
 * Shared API guard. EVERY API route calls one of these helpers.
 *
 * Why the database read matters: middleware runs on the Edge runtime and
 * cannot open a MongoDB connection, so middleware alone can never be the
 * enforcement point. The cookie is signed, but "signed" only proves who the
 * caller is — it does not prove the account is still allowed to act. Blocking
 * an account must therefore be re-checked here, against `users.isBlocked`,
 * on every single request.
 */
export async function requireUser(request?: Request): Promise<Guard> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json(
        { error: "unauthorized", message: "You must be logged in." },
        { status: 401 },
      ),
    };
  }

  if (user.isBlocked) {
    // Blocked traffic is still recorded, so the admin panel can show that a
    // blocked account kept trying. Detections are skipped to avoid loops.
    if (request) {
      await logBlockedAttempt({
        actor: user,
        actorIp: getClientIp(request),
        endpoint: new URL(request.url).pathname,
        method: request.method,
      });
    }
    return { user: null, error: blockedResponse(user.blockedReason) };
  }

  return { user, error: null };
}

/**
 * Role guard. The role is read from the database (via requireUser), not from
 * the cookie payload, so a tampered/forged role claim is useless.
 */
export async function requireRole(role: Role, request?: Request): Promise<Guard> {
  const guard = await requireUser(request);
  if (guard.error) return guard;

  if (guard.user.role !== role) {
    return {
      user: null,
      error: NextResponse.json(
        {
          error: "forbidden",
          message: `This endpoint requires the "${role}" role. You are "${guard.user.role}".`,
        },
        { status: 403 },
      ),
    };
  }

  return guard;
}

export function toPublicUser(user: SessionUser) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    balance: user.balance,
    accountNumber: user.accountNumber,
    cardLast4: user.cardLast4,
    isBlocked: user.isBlocked,
    blockedAt: user.blockedAt,
    blockedReason: user.blockedReason,
    blockedBy: user.blockedBy,
  };
}
