import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession } from "./session";
import type { AppUser, Role } from "./types";

export type SessionUser = {
  id: number;
  username: string;
  name: string;
  role: Role;
  balance: number;
  accountNumber: string;
  cardLast4: string;
  isBlocked: boolean;
  blockedAt: Date | null;
  blockedReason: string | null;
  blockedBy: string | null;
};

export function toSessionUser(user: AppUser): SessionUser {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    balance: user.balance,
    accountNumber: user.accountNumber,
    cardLast4: user.cardLast4,
    isBlocked: Boolean(user.isBlocked),
    blockedAt: user.blockedAt ?? null,
    blockedReason: user.blockedReason ?? null,
    blockedBy: user.blockedBy ?? null,
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function setSessionCookie(user: AppUser): Promise<void> {
  const token = await signSession({
    uid: user.id,
    username: user.username,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Reads the signed cookie and reloads the user from MongoDB.
 * Never trust the role (or the block flag) in the cookie alone: the cookie is
 * only proof of identity, the database is the source of truth for state.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const payload = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!payload) return null;

  const db = await getDb();
  const user = await db.collection<AppUser>("users").findOne({ id: payload.uid });
  if (!user) return null;

  return toSessionUser(user);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "127.0.0.1";
}
