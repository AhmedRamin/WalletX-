#!/usr/bin/env node
/**
 * WalletX Sentinel v2 — connection, seed and password diagnostic.
 *
 *   npm run diagnose
 *
 * Tells you exactly why a login fails:
 *   - which MongoDB URI / database the app is really using
 *   - collection counts (users, transactions, requests, alerts, blocks)
 *   - whether each demo password actually matches the stored bcrypt hash
 *   - which accounts are currently blocked
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { MongoClient } from "mongodb";
import bcrypt from "bcryptjs";

function loadEnvLocal() {
  const file = resolve(process.cwd(), ".env.local");
  if (!existsSync(file)) {
    console.log("[!] No .env.local in", process.cwd());
    console.log("    Copy .env.local.example -> .env.local first.\n");
    return;
  }
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] !== undefined && process.env[key] !== value) {
      console.log(`[!] ${key} is set in your shell and overrides .env.local`);
    }
    if (key) process.env[key] = process.env[key] ?? value;
  }
}

function dbNameFromUri(uri) {
  const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//, "");
  const slash = withoutScheme.indexOf("/");
  if (slash === -1) return "walletx_sentinel";
  return withoutScheme.slice(slash + 1).split("?")[0] || "walletx_sentinel";
}

const EXPECTED = {
  imtiaz: "1234",
  shawon: "1234",
  ritik: "1234",
  turjo: "1234",
  karim: "1234",
  hacker: "hacker123",
  admin: "admin123",
};

async function main() {
  loadEnvLocal();

  const uri = (process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/walletx_sentinel").trim();
  const dbName = dbNameFromUri(uri);

  console.log("\n  WalletX Sentinel v2 — diagnostics\n");
  console.log("  cwd          :", process.cwd());
  console.log("  MONGODB_URI  :", uri.replace(/\/\/[^@]+@/, "//***@"));
  console.log("  database     :", dbName);
  console.log("  AUTH_SECRET  :", process.env.AUTH_SECRET ? "set" : "MISSING (falling back to dev secret)");

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    await client.connect();
  } catch (error) {
    console.error("\n  [X] Cannot reach MongoDB at that URI.\n", String(error), "\n");
    process.exit(1);
  }

  const db = client.db(dbName);
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  console.log("\n  collections  :", names.length ? names.join(", ") : "(none)");

  const [userCount, txCount, reqCount, alertCount, blockCount] = await Promise.all([
    db.collection("users").countDocuments(),
    db.collection("transactions").countDocuments(),
    db.collection("requests").countDocuments(),
    db.collection("alerts").countDocuments(),
    db.collection("blocks").countDocuments(),
  ]);
  console.log(
    `  counts       : users=${userCount} transactions=${txCount} requests=${reqCount} alerts=${alertCount} blocks=${blockCount}`,
  );

  if (userCount === 0) {
    console.log("\n  [X] users is EMPTY — every login will fail.");
    console.log("      Fix: npm run seed\n");
    await client.close();
    return;
  }

  console.log("\n  Accounts:");
  const users = await db.collection("users").find({}).sort({ id: 1 }).toArray();
  for (const user of users) {
    const want = EXPECTED[user.username];
    let check = "n/a";
    if (want && user.passwordHash) {
      try {
        check = (await bcrypt.compare(want, user.passwordHash))
          ? "password OK"
          : "PASSWORD MISMATCH";
      } catch {
        check = "hash unreadable";
      }
    }
    const status = user.isBlocked
      ? `BLOCKED (${user.blockedReason ?? "no reason"})`
      : "active";
    console.log(
      `   - id=${user.id}  ${String(user.username).padEnd(8)} role=${String(user.role).padEnd(8)} ` +
        `balance=${String(user.balance).padEnd(6)} ${check.padEnd(18)} ${status}`,
    );
  }

  const sample = users[0];
  if (sample?.passwordHash) {
    console.log(
      "\n  hash prefix  :",
      String(sample.passwordHash).slice(0, 7),
      "(should be $2a$ or $2b$)",
    );
  }

  if (!users.find((u) => u.username === "admin")) {
    console.log("\n  [X] No admin account — run: npm run seed");
  }
  if (!users.find((u) => u.username === "hacker")) {
    console.log("\n  [X] No attacker account — run: npm run seed");
  }

  await client.close();
  console.log("\n  Done.\n");
}

main().catch((error) => {
  console.error("Diagnose failed:", error);
  process.exit(1);
});
