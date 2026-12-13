import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import type { RequestLog } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await requireRole("admin", request);
  if (guard.error) return guard.error;

  const { searchParams } = new URL(request.url);
  const filter = searchParams.get("filter") ?? "all";
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 100) || 100));

  const query: Record<string, unknown> = {};
  if (filter === "attacks") {
    query.isAttack = true;
  } else if (filter === "IDOR" || filter === "BRUTE_FORCE" || filter === "FLOOD") {
    query.isAttack = true;
    query.attackType = filter;
  }

  const db = await getDb();
  const rows = await db
    .collection<RequestLog>("requests")
    .find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();

  return NextResponse.json({
    filter,
    count: rows.length,
    traffic: rows.map((row) => ({
      id: row._id?.toString() ?? "",
      actorUsername: row.actorUsername,
      attemptedUsername: row.attemptedUsername ?? null,
      actorIp: row.actorIp,
      endpoint: row.endpoint,
      method: row.method,
      status: row.status,
      isAttack: row.isAttack,
      attackType: row.attackType,
      blocked: row.blocked,
      createdAt: row.createdAt,
    })),
  });
}
