import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import type { AppUser, RequestLog } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await requireRole("admin", request);
  if (guard.error) return guard.error;

  const db = await getDb();
  const [users, lastActivity] = await Promise.all([
    db.collection<AppUser>("users").find({}).sort({ id: 1 }).toArray(),
    db
      .collection<RequestLog>("requests")
      .aggregate<{ _id: string; last: Date }>([
        { $group: { _id: "$actorUsername", last: { $max: "$createdAt" } } },
      ])
      .toArray(),
  ]);

  const lastByUser = new Map(lastActivity.map((row) => [row._id, row.last]));

  return NextResponse.json({
    users: users.map((user) => ({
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
      lastActivity: lastByUser.get(user.username) ?? null,
      createdAt: user.createdAt,
    })),
  });
}
