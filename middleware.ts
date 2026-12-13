import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, homeForRole, verifySession } from "./lib/session";

/**
 * Edge middleware = navigation UX, not the security boundary.
 *
 *  - It verifies the HMAC signature, so a forged cookie cannot reach a panel.
 *  - It asks the Node side (/api/session/state) whether the account is still
 *    blocked, because Edge cannot open a MongoDB connection.
 *  - It is NOT sufficient on its own: every API route re-checks the role and
 *    the block flag against the database through lib/guard.ts. A session
 *    cookie that was valid when issued can become invalid (blocked account)
 *    at any moment, and only a DB read can see that.
 */

type SessionState = {
  authenticated: boolean;
  role: "user" | "attacker" | "admin";
  username: string;
  blocked: boolean;
  reason: string | null;
};

async function fetchState(request: NextRequest): Promise<SessionState | null> {
  try {
    const url = new URL("/api/session/state", request.nextUrl.origin);
    const response = await fetch(url, {
      headers: { cookie: request.headers.get("cookie") ?? "" },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    return (await response.json()) as SessionState;
  } catch {
    // Database/temporarily unreachable: fall back to the signed cookie for
    // navigation only. API routes still refuse everything without a DB read.
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const payload = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (!payload) {
    if (pathname === "/login") return NextResponse.next();
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const state = await fetchState(request);
  const role = state?.role ?? payload.role;
  const home = homeForRole(role);
  const blocked = state?.blocked === true;

  // A blocked account may only see the explanation page.
  if (blocked && pathname !== "/blocked") {
    return NextResponse.redirect(new URL("/blocked", request.url));
  }
  if (!blocked && pathname === "/blocked") {
    return NextResponse.redirect(new URL(home, request.url));
  }

  if (pathname === "/login" && !blocked) {
    return NextResponse.redirect(new URL(home, request.url));
  }

  const needs: Record<string, string> = {
    "/dashboard": "user",
    "/hacker": "attacker",
    "/admin": "admin",
  };

  for (const [prefix, requiredRole] of Object.entries(needs)) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      if (role !== requiredRole) {
        // A signed-in account with the wrong role never sees the panel; the
        // 403 page explains the separation (and APIs would refuse anyway).
        return NextResponse.redirect(new URL("/403", request.url));
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/login", "/dashboard/:path*", "/hacker/:path*", "/admin/:path*", "/blocked"],
};
