import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireRole } from "@/lib/guard";
import type { RequestLog } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Attack attempts per minute for the last 15 minutes (including this one). */
export async function GET(request: Request) {
  const guard = await requireRole("admin", request);
  if (guard.error) return guard.error;

  const now = new Date();
  const bucketCount = 15;
  const start = new Date(now);
  start.setSeconds(0, 0);
  start.setMinutes(start.getMinutes() - (bucketCount - 1));

  const db = await getDb();
  const rows = await db
    .collection<RequestLog>("requests")
    .find({ isAttack: true, createdAt: { $gte: start } })
    .project<{ createdAt: Date }>({ createdAt: 1 })
    .toArray();

  const buckets: { label: string; count: number }[] = [];
  for (let i = 0; i < bucketCount; i += 1) {
    const bucketStart = new Date(start);
    bucketStart.setMinutes(start.getMinutes() + i);
    const label = `${String(bucketStart.getHours()).padStart(2, "0")}:${String(
      bucketStart.getMinutes(),
    ).padStart(2, "0")}`;
    buckets.push({ label, count: 0 });
  }

  for (const row of rows) {
    const index = Math.floor((row.createdAt.getTime() - start.getTime()) / 60_000);
    if (index >= 0 && index < bucketCount) buckets[index].count += 1;
  }

  return NextResponse.json({
    timeline: buckets,
    windowMinutes: bucketCount,
    max: Math.max(1, ...buckets.map((bucket) => bucket.count)),
    generatedAt: new Date().toISOString(),
  });
}
