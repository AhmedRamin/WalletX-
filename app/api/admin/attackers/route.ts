import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import type { AppUser, RequestLog } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = {
  _id: string;
  hits: number;
  firstSeen: Date;
  lastSeen: Date;
  types: (string | null)[];
};

/** Aggregated attacker profiles: one row per acting account. */
export async function GET(request: Request) {
  const guard = await requireRole("admin", request);
  if (guard.error) return guard.error;

  const db = await getDb();
  const [rows, users] = await Promise.all([
    db
      .collection<RequestLog>("requests")
      .aggregate<Row>([
        { $match: { isAttack: true } },
        {
          $group: {
            _id: "$actorUsername",
            hits: { $sum: 1 },
            firstSeen: { $min: "$createdAt" },
            lastSeen: { $max: "$createdAt" },
            types: { $addToSet: "$attackType" },
          },
        },
        { $sort: { hits: -1 } },
        { $limit: 25 },
      ])
      .toArray(),
    db.collection<AppUser>("users").find({}).toArray(),
  ]);

  const byUsername = new Map(users.map((user) => [user.username, user]));

  return NextResponse.json({
    attackers: rows.map((row) => {
      const user = byUsername.get(row._id);
      return {
        username: row._id,
        hits: row.hits,
        firstSeen: row.firstSeen,
        lastSeen: row.lastSeen,
        types: row.types.filter((type): type is string => Boolean(type)),
        role: user?.role ?? "unknown",
        isBlocked: Boolean(user?.isBlocked),
        blockedReason: user?.blockedReason ?? null,
        blockedBy: user?.blockedBy ?? null,
      };
    }),
  });
}
