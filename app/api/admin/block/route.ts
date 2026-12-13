import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import type { AppUser, BlockEntry } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Manual block / unblock. Writes users.isBlocked AND a row in `blocks`
 * (the audit trail). Role is verified from the database by requireRole,
 * never from the cookie alone.
 */
export async function POST(request: Request) {
  const guard = await requireRole("admin", request);
  if (guard.error) return guard.error;
  const admin = guard.user;

  let username = "";
  let action = "";
  let reason = "";

  try {
    const body = (await request.json()) as {
      username?: unknown;
      action?: unknown;
      reason?: unknown;
    };
    username = String(body.username ?? "").trim();
    action = String(body.action ?? "").trim();
    reason = String(body.reason ?? "").trim().slice(0, 200);
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!username) return NextResponse.json({ error: "username is required." }, { status: 400 });
  if (action !== "block" && action !== "unblock") {
    return NextResponse.json({ error: "action must be 'block' or 'unblock'." }, { status: 400 });
  }
  if (username === admin.username) {
    return NextResponse.json({ error: "You cannot block the admin account." }, { status: 400 });
  }

  const db = await getDb();
  const users = db.collection<AppUser>("users");
  const target = await users.findOne({ username });
  if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const now = new Date();
  const finalReason = reason || (action === "block" ? "Manual block by admin" : "Manual unblock by admin");

  if (action === "block") {
    await users.updateOne(
      { username },
      {
        $set: {
          isBlocked: true,
          blockedAt: now,
          blockedReason: finalReason,
          blockedBy: admin.username,
        },
      },
    );
  } else {
    await users.updateOne(
      { username },
      {
        $set: {
          isBlocked: false,
          blockedAt: null,
          blockedReason: null,
          blockedBy: null,
          lastUnblockedAt: now,
        },
      },
    );
  }

  const entry: BlockEntry = {
    username,
    action,
    reason: finalReason,
    by: admin.username,
    source: "admin",
    createdAt: now,
  };
  await db.collection<BlockEntry>("blocks").insertOne(entry);

  return NextResponse.json({
    ok: true,
    username,
    action,
    isBlocked: action === "block",
    reason: finalReason,
    by: admin.username,
  });
}
