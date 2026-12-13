import { redirect } from "next/navigation";
import { getCurrentUser, type SessionUser } from "./auth";
import type { Role } from "./types";

/**
 * Server-component guard. Middleware already filters navigation, but pages
 * re-check against the database as defence in depth (and to get the user).
 */
export async function requirePageUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.isBlocked) redirect("/blocked");
  return user;
}

export async function requirePageRole(role: Role): Promise<SessionUser> {
  const user = await requirePageUser();
  if (user.role !== role) redirect("/403");
  return user;
}
