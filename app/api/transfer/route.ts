import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/guard";
import { logRequest } from "@/lib/sentinel";
import type { AppUser, Transaction } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Demo transfer: debit sender, credit recipient, write a transaction row. */
export async function POST(request: Request) {
  const guard = await requireUser(request);
  if (guard.error) return guard.error;
  const user = guard.user;
  const ip = getClientIp(request);

  let toUsername = "";
  let amount = 0;
  let note = "";

  try {
    const body = (await request.json()) as {
      toUsername?: unknown;
      amount?: unknown;
      note?: unknown;
    };
    toUsername = String(body.toUsername ?? "").trim().toLowerCase();
    amount = Number(body.amount);
    note = String(body.note ?? "").trim().slice(0, 80);
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const fail = async (message: string, status: number) => {
    await logRequest({
      actor: { id: user.id, username: user.username, role: user.role },
      actorIp: ip,
      endpoint: "/api/transfer",
      method: "POST",
      status,
    });
    return NextResponse.json({ error: message }, { status });
  };

  if (!toUsername) return fail("Recipient username is required.", 400);
  if (!Number.isFinite(amount) || amount <= 0) {
    return fail("Amount must be greater than zero.", 400);
  }
  if (amount > 1_000_000) return fail("Amount is too large for this demo.", 400);
  if (toUsername === user.username) return fail("You cannot send money to yourself.", 400);

  const db = await getDb();
  const users = db.collection<AppUser>("users");
  const recipient = await users.findOne({ username: toUsername });
  if (!recipient) return fail("Recipient not found.", 404);
  if (recipient.isBlocked) return fail("Recipient account is blocked.", 400);

  // Atomic debit: only succeeds while the balance is sufficient.
  const debit = await users.updateOne(
    { id: user.id, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
  );
  if (debit.modifiedCount === 0) return fail("Insufficient balance.", 400);

  await users.updateOne({ id: recipient.id }, { $inc: { balance: amount } });

  const transaction: Transaction = {
    id: Date.now(),
    fromUserId: user.id,
    toUserId: recipient.id,
    fromUsername: user.username,
    toUsername: recipient.username,
    amount,
    note: note || "Wallet transfer",
    createdAt: new Date(),
  };
  await db.collection<Transaction>("transactions").insertOne(transaction);

  await logRequest({
    actor: { id: user.id, username: user.username, role: user.role },
    actorIp: ip,
    endpoint: "/api/transfer",
    method: "POST",
    status: 200,
  });

  return NextResponse.json({
    ok: true,
    amount,
    to: recipient.username,
    newBalance: user.balance - amount,
  });
}
