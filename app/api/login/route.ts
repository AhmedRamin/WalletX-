import { NextResponse } from "next/server";
import { getClientIp, setSessionCookie, verifyPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { homeForRole } from "@/lib/session";
import { logRequest } from "@/lib/sentinel";
import type { AppUser } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let username = "";
  let password = "";

  try {
    const body = (await request.json()) as { username?: unknown; password?: unknown };
    username = String(body.username ?? "").trim();
    password = String(body.password ?? "");
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!username || !password) {
    return NextResponse.json(
      { error: "Username and password are required." },
      { status: 400 },
    );
  }

  const db = await getDb();
  const users = db.collection<AppUser>("users");
  const user = await users.findOne({ username });
  const ip = getClientIp(request);

  // Friendly hint when the demo has not been seeded yet.
  if (!user && (await users.countDocuments()) === 0) {
    return NextResponse.json(
      { error: "Database is empty. Run `npm run seed` in the project folder, then try again." },
      { status: 503 },
    );
  }

  const passwordOk = user ? await verifyPassword(password, user.passwordHash) : false;

  if (!user || !passwordOk) {
    // Every failed credential check is logged; the brute-force rule counts them.
    await logRequest({
      actor: null,
      attemptedUsername: username,
      actorIp: ip,
      endpoint: "/api/login",
      method: "POST",
      status: 401,
      loginFailure: true,
    });
    return NextResponse.json(
      { error: "Invalid credentials. Please try again." },
      { status: 401 },
    );
  }

  // Blocked accounts cannot log in at all — even with the right password.
  if (user.isBlocked) {
    await logRequest({
      actor: { id: user.id, username: user.username, role: user.role },
      actorIp: ip,
      endpoint: "/api/login",
      method: "POST",
      status: 403,
      blocked: true,
    });
    return NextResponse.json(
      {
        error: "account_blocked",
        message:
          "This account is blocked by WalletX Sentinel and cannot sign in. " +
          "An administrator must unblock it from the admin console.",
        reason: user.blockedReason ?? null,
      },
      { status: 403 },
    );
  }

  await setSessionCookie(user);

  await logRequest({
    actor: { id: user.id, username: user.username, role: user.role },
    actorIp: ip,
    endpoint: "/api/login",
    method: "POST",
    status: 200,
  });

  return NextResponse.json({
    ok: true,
    username: user.username,
    role: user.role,
    redirect: homeForRole(user.role),
  });
}
