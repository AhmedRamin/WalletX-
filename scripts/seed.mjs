#!/usr/bin/env node
/**
 * WalletX Sentinel v2 — seed script.
 *
 *   npm run seed
 *
 * Idempotent: drops the demo collections and recreates them from scratch.
 * Reads MONGODB_URI from .env.local (falling back to the local default).
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { MongoClient } from "mongodb";
import bcrypt from "bcryptjs";

function loadEnvLocal() {
  const file = resolve(process.cwd(), ".env.local");
  if (!existsSync(file)) return;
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
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function dbNameFromUri(uri) {
  const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//, "");
  const slash = withoutScheme.indexOf("/");
  if (slash === -1) return "walletx_sentinel";
  const name = withoutScheme.slice(slash + 1).split("?")[0];
  return name || "walletx_sentinel";
}

const DEMO_USERS = [
  { id: 1, username: "imtiaz", name: "Imtiaz Ahmed", balance: 5000, cardLast4: "4829" },
  { id: 2, username: "shawon", name: "Shawon Islam", balance: 12000, cardLast4: "7310" },
  { id: 3, username: "ritik", name: "Ritik Hasan", balance: 300, cardLast4: "2045" },
  { id: 4, username: "turjo", name: "Turjo Rahman", balance: 8500, cardLast4: "9182" },
  { id: 5, username: "karim", name: "Karim Uddin", balance: 1500, cardLast4: "3367" },
];

const HACKER = {
  id: 6,
  username: "hacker",
  name: "Demo Attacker",
  balance: 0,
  cardLast4: "0000",
  password: "hacker123",
  role: "attacker",
};

const ADMIN = {
  id: 7,
  username: "admin",
  name: "Sentinel Admin",
  balance: 0,
  cardLast4: "0001",
  password: "admin123",
  role: "admin",
};

function daysAgo(days, hour = 10) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 24, 0, 0);
  return date;
}

async function main() {
  loadEnvLocal();

  const uri = (process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/walletx_sentinel").trim();
  const dbName = dbNameFromUri(uri);
  console.log(`\n  WalletX Sentinel v2 — seeding database "${dbName}"`);
  console.log(`  URI: ${uri.replace(/\/\/[^@]+@/, "//***@")}\n`);

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });

  try {
    await client.connect();
  } catch (error) {
    console.error("  [X] Could not connect to MongoDB at that URI.");
    console.error("      Start a local server first, for example:");
    console.error("      docker run -d -p 27017:27017 --name walletx-mongo mongo:7");
    console.error("      or:  mongod --dbpath ./data --bind_ip 127.0.0.1 --port 27017");
    console.error("      Then check that .env.local has MONGODB_URI=mongodb://127.0.0.1:27017/walletx_sentinel");
    console.error("\n" + String(error) + "\n");
    process.exit(1);
  }

  const db = client.db(dbName);

  // Idempotent reset of every demo collection (including the audit log).
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const existing = new Set(collections.map((item) => item.name));
  for (const name of ["users", "transactions", "requests", "alerts", "blocks"]) {
    if (existing.has(name)) await db.collection(name).drop();
  }

  const userHash = await bcrypt.hash("1234", 10);
  const hackerHash = await bcrypt.hash(HACKER.password, 10);
  const adminHash = await bcrypt.hash(ADMIN.password, 10);
  const now = new Date();

  const users = DEMO_USERS.map((user) => ({
    ...user,
    passwordHash: userHash,
    role: "user",
    accountNumber: `WX-${1000 + user.id}-${user.cardLast4}`,
    isBlocked: false,
    blockedAt: null,
    blockedReason: null,
    blockedBy: null,
    lastUnblockedAt: null,
    createdAt: now,
  }));

  users.push({
    id: HACKER.id,
    username: HACKER.username,
    name: HACKER.name,
    balance: 0,
    cardLast4: HACKER.cardLast4,
    passwordHash: hackerHash,
    role: HACKER.role,
    accountNumber: `WX-${1000 + HACKER.id}-${HACKER.cardLast4}`,
    isBlocked: false,
    blockedAt: null,
    blockedReason: null,
    blockedBy: null,
    lastUnblockedAt: null,
    createdAt: now,
  });

  users.push({
    id: ADMIN.id,
    username: ADMIN.username,
    name: ADMIN.name,
    balance: 0,
    cardLast4: ADMIN.cardLast4,
    passwordHash: adminHash,
    role: ADMIN.role,
    accountNumber: `WX-${1000 + ADMIN.id}-${ADMIN.cardLast4}`,
    isBlocked: false,
    blockedAt: null,
    blockedReason: null,
    blockedBy: null,
    lastUnblockedAt: null,
    createdAt: now,
  });

  await db.collection("users").insertMany(users);

  const transactions = [
    {
      id: 1001,
      fromUserId: 0,
      toUserId: 1,
      fromUsername: "walletx_payroll",
      toUsername: "imtiaz",
      amount: 3500,
      note: "Salary deposit",
      createdAt: daysAgo(2, 9),
    },
    {
      id: 1002,
      fromUserId: 1,
      toUserId: 2,
      fromUsername: "imtiaz",
      toUsername: "shawon",
      amount: 120,
      note: "Split lunch",
      createdAt: daysAgo(1, 13),
    },
    {
      id: 1003,
      fromUserId: 1,
      toUserId: 0,
      fromUsername: "imtiaz",
      toUsername: "apple_store",
      amount: 49.99,
      note: "App Store",
      createdAt: daysAgo(3, 18),
    },
    {
      id: 1004,
      fromUserId: 1,
      toUserId: 4,
      fromUsername: "imtiaz",
      toUsername: "turjo",
      amount: 300,
      note: "Concert ticket",
      createdAt: daysAgo(5, 20),
    },
    {
      id: 1005,
      fromUserId: 3,
      toUserId: 5,
      fromUsername: "ritik",
      toUsername: "karim",
      amount: 100,
      note: "Cricket bet (friendly)",
      createdAt: daysAgo(1, 16),
    },
    {
      id: 1006,
      fromUserId: 0,
      toUserId: 4,
      fromUsername: "walletx_payroll",
      toUsername: "turjo",
      amount: 1500,
      note: "Freelance payout",
      createdAt: daysAgo(4, 11),
    },
    {
      id: 1007,
      fromUserId: 5,
      toUserId: 1,
      fromUsername: "karim",
      toUsername: "imtiaz",
      amount: 500,
      note: "Rent share",
      createdAt: daysAgo(6, 19),
    },
  ];

  await db.collection("transactions").insertMany(transactions);

  // Fresh monitoring state + the indexes the detection engine relies on.
  await db.collection("users").createIndex({ username: 1 }, { unique: true });
  await db.collection("users").createIndex({ id: 1 }, { unique: true });
  await db.collection("transactions").createIndex({ createdAt: -1 });
  await db.collection("requests").createIndex({ createdAt: -1 });
  await db.collection("requests").createIndex({ actorUsername: 1, createdAt: -1 });
  await db.collection("requests").createIndex({ actorIp: 1, createdAt: -1 });
  await db.collection("requests").createIndex({ isAttack: 1, createdAt: -1 });
  await db.collection("requests").createIndex({ attackType: 1, createdAt: -1 });
  await db.collection("alerts").createIndex({ createdAt: -1 });
  await db.collection("alerts").createIndex({ type: 1, actorUsername: 1, createdAt: -1 });
  // This unique index is what makes alert de-duplication race-safe when a
  // flood fires dozens of parallel requests at the same moment.
  await db
    .collection("alerts")
    .createIndex(
      { type: 1, actorUsername: 1, blocked: 1, timeBucket: 1 },
      { unique: true },
    );
  await db.collection("blocks").createIndex({ createdAt: -1 });
  await db.collection("blocks").createIndex({ username: 1, createdAt: -1 });

  console.log(`  [OK] ${users.length} accounts (5 customers + 1 attacker + 1 admin)`);
  console.log(`  [OK] ${transactions.length} seeded transactions`);
  console.log("  [OK] requests + alerts + blocks cleared (clean monitoring state)");
  console.log("\n  +----------------+------------+------------------+-----------+");
  console.log("  | LOGIN          | PASSWORD   | ROLE             | PANEL     |");
  console.log("  +----------------+------------+------------------+-----------+");
  for (const user of DEMO_USERS) {
    console.log(
      `  | ${user.username.padEnd(14)} | ${"1234".padEnd(10)} | ${"customer".padEnd(16)} | ${"/dashboard".padEnd(9)} |`,
    );
  }
  console.log("  | hacker         | hacker123  | attacker         | /hacker   |");
  console.log("  | admin          | admin123   | admin            | /admin    |");
  console.log("  +----------------+------------+------------------+-----------+\n");

  await client.close();
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});
