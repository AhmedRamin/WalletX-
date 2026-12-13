import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import type { Alert } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES = new Set(["IDOR", "BRUTE_FORCE", "FLOOD", "AUTO_BLOCK"]);

export async function GET(request: Request) {
  const guard = await requireRole("admin", request);
  if (guard.error) return guard.error;

  const { searchParams } = new URL(request.url);
  const limit = Math.min(300, Math.max(1, Number(searchParams.get("limit") ?? 100) || 100));
  const type = searchParams.get("type");

  const filter: Record<string, unknown> = {};
  if (type && TYPES.has(type)) filter.type = type;

  const db = await getDb();
  const alerts = await db
    .collection<Alert>("alerts")
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();

  return NextResponse.json({
    count: alerts.length,
    alerts: alerts.map((alert) => ({
      id: alert._id?.toString() ?? "",
      type: alert.type,
      severity: alert.severity,
      actorUsername: alert.actorUsername,
      actorIp: alert.actorIp,
      endpoint: alert.endpoint,
      method: alert.method,
      detail: alert.detail,
      blocked: alert.blocked,
      createdAt: alert.createdAt,
    })),
  });
}
