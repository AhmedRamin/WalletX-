import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE,
  homeForRole,
  readSessionUnsigned,
  verifySession,
} from "./lib/session";

/**
 * Edge middleware = navigation UX, not the security boundary.
 *
 * What it does:
 *  - sends anonymous visitors to /login (and remembers where they were going),
 *  - sends a signed-in account to the panel that belongs to its role,
 *  - redirects blocked accounts to /blocked.
 *
 * What it deliberately does NOT do: decide whether the session is genuine.
 * That job belongs to the Node runtime, because:
 *
 *  1. On Vercel the Edge bundle gets `AUTH_SECRET` inlined at BUILD time while
 *     route handlers read it at REQUEST time. If the two ever disagree (a
 *     rotated secret, an env var added after the last deploy, a `.env` file
 *     that only the serverless function sees), an HC-verified check in
 *     middleware would reject a valid cookie — and every panel would bounce
 *     back to /login in a loop. Reading the payload unsigned here makes the
 *     routing immune to that.
 *  2. Edge cannot open a MongoDB connection, so it can never know whether an
 *     account has been blocked since the cookie was issued.
 *
 * Real enforcement lives in:
 *  - lib/page-guard.ts  (Node, verifies the HMAC on every page render),
 *  - lib/guard.ts       (Node, re-reads role + isBlocked from MongoDB on
 *                        every API request).
 *
 * Consequence of a forged cookie: it is routed to a panel whose page guard
 * immediately rejects it. No data, no API access.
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
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return null;
    return (await response.json()) as SessionState;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  // Prefer the signature-checked payload; fall back to an unsigned read so an
  // Edge/Node AUTH_SECRET mismatch cannot create a redirect loop.
  const session = (await verifySession(token)) ?? readSessionUnsigned(token);

  if (!session) {
    if (pathname === "/login") return NextResponse.next();
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Role and block state come from the database when the call succeeds; the
  // cookie payload is the fallback so a slow/failed call never locks the UI.
  const state = await fetchState(request);
  const role = state?.authenticated ? state.role : session.role;
  const blocked = state?.blocked === true;
  const home = homeForRole(role);

  // A blocked account may only see the explanation page.
  if (blocked && pathname !== "/blocked") {
    return NextResponse.redirect(new URL("/blocked", request.url));
  }
  if (!blocked && pathname === "/blocked") {
    return NextResponse.redirect(new URL(home, request.url));
  }

  if (pathname === "/login") {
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
