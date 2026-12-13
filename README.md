# WalletX Sentinel v2

A complete, runnable **Next.js 15 (App Router, TypeScript)** classroom demo of a wallet
security problem and its monitoring console, backed by **MongoDB** through the official
`mongodb` driver.

Three separate panels, three separate roles:

| Panel | Role | What it shows |
|---|---|---|
| `/dashboard` | `user` (customer) | Own balance, account number, card, transactions, working transfer form. **Safe by design** — cross-account reads are refused. |
| `/hacker` | `attacker` | An old-school attack console firing real IDOR, brute-force, flood and enumeration requests at the API, with the raw HTTP status and JSON. |
| `/admin` | `admin` | Live alert feed, attacker profiles, traffic log, per-minute attack chart, manual block/unblock and automatic blocks by threshold. |

The UI is deliberately **2005-era plain**: light-gray background, white boxes with 1px
borders, dense bordered tables, flat beveled buttons, blue underlined links, no shadows,
gradients or rounded corners. It is designed to stay readable on a projector.

> **Demo software.** Fake money, fake accounts, intentionally weak demo passwords, and one
> deliberately vulnerable API endpoint. Never deploy this as a real wallet.

---

## 1. Stack

- Next.js 15 (App Route Handlers, middleware on the Edge runtime)
- TypeScript (strict)
- MongoDB 6/7 via the official `mongodb` driver (local `mongod` or Atlas free tier)
- `bcryptjs` for password hashes
- HMAC-SHA256 signed session cookie using Web Crypto (`crypto.subtle`), verified in both Node and Edge
- Plain CSS with a small set of semantic classes (`app/globals.css`) — Tailwind is installed only as the CSS pipeline

---

## 2. Prerequisites

- Node.js **18.18+** (tested on Node 24) and npm
- A MongoDB server. Pick one:
  - **Docker (easiest):**
    ```bash
    docker run -d -p 27017:27017 --name walletx-mongo mongo:7
    ```
  - **Local install:** install MongoDB Community Server, then:
    ```bash
    mkdir -p ./data
    mongod --dbpath ./data --bind_ip 127.0.0.1 --port 27017
    ```
  - **MongoDB Atlas free tier:** see section 7.

---

## 3. Setup

```bash
cd walletx-sentinel-v2
npm install
npm run seed        # drops + recreates the demo collections
npm run diagnose    # optional: verify URI, counts, passwords, block state
npm run dev         # http://localhost:3000
```

`.env.local` is already included:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/walletx_sentinel
AUTH_SECRET=walletx-sentinel-v2-dev-secret-change-me
```

Every process (`next dev`, `next start`, `seed`, `diagnose`) reads the same file. The
database name is taken from the URI path, so switching to Atlas is a one-line change.

Production-style run:

```bash
npm run build
npm run start
```

---

## 4. Demo logins

| Role | Username | Password | Lands on |
|---|---|---|---|
| Customer | `imtiaz` | `1234` | `/dashboard` (balance ৳5,000) |
| Customer | `shawon` | `1234` | `/dashboard` (balance ৳12,000 — the victim) |
| Customer | `ritik` | `1234` | `/dashboard` (৳300) |
| Customer | `turjo` | `1234` | `/dashboard` (৳8,500) |
| Customer | `karim` | `1234` | `/dashboard` (৳1,500) |
| **Attacker** | `hacker` | `hacker123` | `/hacker` |
| **Admin** | `admin` | `admin123` | `/admin` |

The login page lists the customer / hacker / admin accounts with one-click “use” buttons so
the presenter can switch fast. Use a normal window for the customer and an incognito window
for the attacker/admin to keep both sessions alive.

---

## 5. Class presentation — 8-step demo script

1. **Customer login.** Open `http://localhost:3000/login`, click **use** on `imtiaz`, sign in.
   Show the dashboard: balance ৳5,000, account number, card, transactions, transfer form.
   Point out there is no link to any other user and no link to the hacker panel.
2. **Try to read another user's balance as imtiaz.** The UI does not offer it — type the API
   URL in the address bar of the same browser:
   `http://localhost:3000/api/v1/users/2/balance`
   (This is the *secure* endpoint. A real attacker would also just change the id.)
3. **See the refusal.** The browser shows `403 {"error":"forbidden", ...}`. Explain
   object-level authorization: being logged in does not mean you may read any object.
   Sentinel has already recorded this as a blocked **IDOR** alert.
4. **Switch to the attacker.** Sign out (or use incognito) and log in as `hacker` /
   `hacker123`. The attack console opens. Keep the victim id at `2` (shawon).
5. **Fire IDOR on the legacy endpoint.** Click **fire** on row *IDOR — legacy*
   (`GET /api/v0/users/2/balance`). The live panel shows `HTTP 200` and shawon's
   **৳12,000** — the IDOR/BOLA leak. Fire row *IDOR — secure* to show the same request
   returning `403`. (Three IDOR attempts within 10 minutes auto-block the account.)
6. **Fire brute force.** Click **fire** on row *Brute force*: 8 wrong passwords against
   `shawon`, each a real bcrypt check recorded as `401`. At the 5th failure Sentinel
   **auto-blocks the hacker account**. Fire another attack and show
   `403 account_blocked`.
7. **Switch to the admin.** Log in as `admin` / `admin123`. Watch the live feed (3s refresh):
   CRITICAL IDOR (one allowed/leaked, one blocked), HIGH BRUTE_FORCE, CRITICAL AUTO_BLOCK.
   Show the stats, the blocked-account count, the attacker profiles table (hacker is
   **BLOCKED**, with the block/unblock button right there), the traffic log and the
   attacks-per-minute chart.
8. **Unblock and explain the swap.** In the Users table press **Unblock** on `hacker`, give a
   reason — the audit entry is written to the `blocks` collection and the hacker can log in
   again. Close by explaining that changing only `MONGODB_URI` to an Atlas SRV string moves
   the whole demo to the cloud.

Optional extra: in the attacker console, click **flood** twice within 10 seconds (20 + 20
requests) to cross the 25-requests-in-10-seconds rule and watch a second AUTO_BLOCK; run
**mass enumeration** against `/api/v0` to dump ids 1–5 in one table.

---

## 6. Architecture

```
                              browser (3 roles)
                                     |
             +-----------------------+-----------------------+
             |                       |                       |
        /dashboard               /hacker                  /admin
        (customer)              (attacker)                (admin)
             |                       |                       |
             +-------- Next.js App Router (Node runtime) ---+
                                     |
              middleware.ts (Edge) — verifies HMAC cookie,
              asks /api/session/state for blocked/role, routes panels
                                     |
             +-----------------------+-----------------------+
             |                       |                       |
       lib/guard.ts             lib/sentinel.ts         lib/auth.ts
   requireUser/requireRole     rules + alerts +        session cookie,
   (DB read on EVERY call)     auto-block engine       bcrypt, current user
             |                       |                       |
             +-----------------------+-----------------------+
                                     |
                          MongoDB (official driver)
              users · transactions · requests · alerts · blocks
                                     ^
                                     |
                     scripts/seed.mjs · scripts/diagnose.mjs
```

Request flow for an attack:

```
hacker click
  -> POST /api/attack/... or GET /api/v0|v1/users/:id/balance
  -> requireRole("attacker") / requireUser()  [DB: role + isBlocked]
  -> endpoint logic (secure 403 or legacy 200)
  -> logRequest()  [insert requests row -> detect -> alerts -> auto-block?]
  -> admin console polls /api/admin/* every 3s
```

---

## 7. Switching to MongoDB Atlas (free tier)

1. Create a free **M0** cluster at <https://www.mongodb.com/atlas>.
2. Create a database user (e.g. `walletx`) with a strong password.
3. Network Access → allow your IP (or `0.0.0.0/0` for a class demo).
4. Copy the connection string and append the database name:
   ```
   mongodb+srv://walletx:PASSWORD@cluster0.xxxxx.mongodb.net/walletx_sentinel?retryWrites=true&w=majority
   ```
5. Replace `MONGODB_URI` in `.env.local` with it. Keep `AUTH_SECRET` as is.
6. Run `npm run seed`, then `npm run dev` (or `npm run build && npm run start`).

Nothing else changes: the app reads the db name from the URI path, the collections and
indexes are created by the seed, and the driver handles SRV/TLS.

### 7.1 This project is already pointed at Atlas

`.env.local` in this folder already contains a working Atlas **standard** connection string
(not `mongodb+srv://`) for the database `walletx_sentinel` on cluster
`cluster0.oohn7gy.mongodb.net`, seeded with the 7 demo accounts. So `npm run dev` works
without a local `mongod`.

**Why not `mongodb+srv://`?** The SRV form requires a DNS SRV lookup. Many ISPs, routers and
corporate/VPN DNS servers refuse those queries, and Node's `c-ares` resolver on Windows often
does too, producing:

```
querySrv ECONNREFUSED _mongodb._tcp.cluster0.oohn7gy.mongodb.net
```

Listing the three shard hosts directly in a `mongodb://` URI avoids SRV entirely and is the
most portable option for a classroom machine. Get it from Atlas → **Connect** → **Drivers** →
*Standard connection string*, or change your DNS to `8.8.8.8` and keep the SRV form.

Because that file holds a live password:

- it is listed in `.gitignore` (`*.env*.local`) — never commit it or paste it in a chat,
  a report or a screenshot;
- rotate the cluster password (**Database Access → Edit → Edit Password**) and update
  `MONGODB_URI` in `.env.local` whenever it has been exposed;
- to go back to a local database, comment the SRV line and uncomment
  `MONGODB_URI=mongodb://127.0.0.1:27017/walletx_sentinel`, then `npm run seed` again;
- run `npm run seed` after pointing at a clean Atlas database — the app shows
  "Database is empty. Run `npm run seed`" until the demo accounts exist.

---

## 8. Collections

| Collection | Purpose |
|---|---|
| `users` | id, username, name, passwordHash, role, balance, accountNumber, cardLast4, isBlocked, blockedAt, blockedReason, blockedBy, createdAt |
| `transactions` | Transfer rows written by the wallet (from/to user, amount, note, time) |
| `requests` | One row per recorded API call: actor, IP, endpoint, method, status, isAttack, attackType, blocked, time |
| `alerts` | Detection output: type, severity, actor, IP, endpoint, detail, blocked, time (+ 15s dedupe bucket) |
| `blocks` | Audit log: username, action (`block`/`unblock`), reason, by, source (`admin`/`auto`), time |

---

## 9. Detection rules and auto-block

| Rule | Trigger | Severity | Auto-block |
|---|---|---|---|
| **IDOR** | Authenticated request to `/api/v0/users/{id}/balance` or `/api/v1/users/{id}/balance` where `id != session.uid` | CRITICAL | 3 attempts / 10 min → block the acting account |
| **BRUTE_FORCE** | 5+ failed credential checks for the same username or IP in 5 min | HIGH | 5 failures / 5 min → block the actor (or the targeted account for an anonymous login-page attack) |
| **FLOOD** | 25+ requests from one account/IP in 10 s | MEDIUM | 25 requests / 10 s → block the acting account |
| **AUTO_BLOCK** | Emitted by the engine whenever it blocks an account | CRITICAL | — |

Implementation notes (`lib/sentinel.ts`):

- Every logged request is written to `requests` **before** the rules run, so a parallel
  flood burst is counted correctly.
- Alert de-duplication uses a unique index on
  `(type, actorUsername, blocked, timeBucket)` where `timeBucket = floor(now / 15s)`.
- Auto-blocking uses one atomic `findOneAndUpdate({ isBlocked: { $ne: true } })`; only the
  winner writes the `blocks` audit entry and the AUTO_BLOCK alert. A 30-request flood
  therefore produces exactly one audit entry, not thirty.
- Admins are never auto-blocked (the console polls constantly); admin polling is also not
  written to `requests`, keeping the demo feed focused on customer/attacker traffic.
- The original API-Sentinel teammate project used an ML classifier. This demo keeps the
  same ingest → classify → alert → act shape with readable rules.

### Block enforcement (both layers)

1. **Middleware (Edge)**: verifies the HMAC cookie, then asks `/api/session/state` (a Node
   route that reads MongoDB) whether the account is blocked, and redirects blocked sessions
   to `/blocked`. Edge cannot open a MongoDB connection, so middleware alone can never be
   the enforcement point.
2. **Every API route**: `requireUser()` / `requireRole()` in `lib/guard.ts` reloads the user
   from `users` and refuses blocked accounts with `403 account_blocked`. The role is read
   from the database, never trusted from the cookie payload.
3. Blocked logins are refused by `/api/login` with `403` and a clear message.
4. Requests from an already-blocked account are still recorded in `requests` as blocked
   traffic, so the admin can see the persistence.

---

## 10. API map

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/api/login` | public | Sign in (403 when blocked) |
| POST | `/api/logout` | session | Clear cookie |
| GET | `/api/session/state` | session | Role + blocked state (used by middleware) |
| GET | `/api/balance` | user | Own balance only |
| POST | `/api/transfer` | user | Send money, write transaction |
| GET | `/api/v1/users/[id]/balance` | session | **Secure** — 403 unless `id === uid` |
| GET | `/api/v0/users/[id]/balance` | session | **Deliberately vulnerable** — IDOR |
| POST | `/api/attack/brute-force` | attacker | 8–10 wrong passwords (real bcrypt checks) |
| POST | `/api/attack/flood` | attacker | One flood request |
| GET | `/api/admin/stats` | admin | Counters |
| GET | `/api/admin/alerts` | admin | Alert feed (`?type=`) |
| GET | `/api/admin/attackers` | admin | Aggregated attacker profiles |
| GET | `/api/admin/traffic` | admin | Last 100 requests (`?filter=`) |
| GET | `/api/admin/timeline` | admin | Attacks per minute, 15 min |
| GET | `/api/admin/users` | admin | Users + block state + last activity |
| POST | `/api/admin/block` | admin | Block / unblock + audit entry |

---

## 11. Scripts

| Command | What it does |
|---|---|
| `npm run seed` | Drops `users`, `transactions`, `requests`, `alerts`, `blocks`, recreates 7 accounts, 7 transactions, all indexes, prints credentials. Clear error if MongoDB is unreachable. |
| `npm run diagnose` | Prints URI, database, collection counts, per-account bcrypt password check and block status. |
| `npm run dev` | Development server. |
| `npm run build` | Production build (type-checks too). |
| `npm run start` | Serve the production build. |
| `npm run typecheck` | `tsc --noEmit`. |

---

## 12. Project structure

```
walletx-sentinel-v2/
├── app/
│   ├── layout.tsx                 root layout + global CSS
│   ├── globals.css                2005-era design system (semantic classes)
│   ├── page.tsx                   landing page
│   ├── login/page.tsx             sign-in + demo accounts
│   ├── dashboard/page.tsx         customer panel (server component)
│   ├── hacker/page.tsx            attacker shell
│   ├── admin/page.tsx             admin shell
│   ├── blocked/page.tsx           blocked-account explanation
│   ├── 403/page.tsx               wrong-role page
│   └── api/
│       ├── login|logout|session/state/
│       ├── balance/  transfer/
│       ├── v0/users/[id]/balance/   legacy, intentionally vulnerable
│       ├── v1/users/[id]/balance/   secure comparison
│       ├── attack/brute-force|flood/
│       └── admin/stats|alerts|attackers|traffic|timeline|users|block/
├── components/
│   ├── SiteHeader.tsx  LogoutButton.tsx  LoginForm.tsx
│   ├── SendMoneyForm.tsx
│   ├── HackerConsole.tsx          attack table + raw result panel
│   └── AdminConsole.tsx           live console (3s polling)
├── lib/
│   ├── session.ts                 HMAC cookie (Edge + Node)
│   ├── db.ts                      Mongo client / URI -> db name
│   ├── types.ts                   collections + DTO types
│   ├── auth.ts                    bcrypt, cookie, current user
│   ├── guard.ts                   requireUser / requireRole (DB-backed)
│   ├── sentinel.ts                detection rules + auto-block
│   └── page-guard.ts              server-component role guard
├── scripts/seed.mjs  scripts/diagnose.mjs
├── middleware.ts
├── .env.local  .env.local.example
├── package.json  tsconfig.json  next.config.ts
└── README.md
```

---

## 13. Security notes (read this before presenting)

- **`/api/v0/users/[id]/balance` is intentionally vulnerable.** It only checks that the
  caller is logged in, not that the record belongs to the caller. This is an IDOR/BOLA
  flaw kept for a before/after comparison. It is marked with the comment
  `// VULNERABILITY (intentional, demo only): missing ownership check — IDOR/BOLA`.
- `AUTH_SECRET` in `.env.local` is a demo value. Use a long random string for anything else.
- Demo passwords (`1234`, `hacker123`, `admin123`) are public by design.
- Blocks are permanent until an admin unblocks the account; there is no timer.
- The seed **drops** the demo collections. Do not run it against a database that holds data
  you care about.
- This is not a hardened production app: no CSRF tokens, no rate limiter at the proxy
  layer, no HTTPS/local TLS, and its “attacker” role is a teaching device.

---

## 14. Troubleshooting

| Symptom | Fix |
|---|---|
| `npm run seed` says it cannot connect | Start `mongod` or the Docker container; check `.env.local` URI and port 27017. |
| Login returns 503 “Database is empty” | Run `npm run seed`. |
| Login returns 401 for a known password | Run `npm run diagnose` — it verifies each bcrypt hash and block state. |
| Every login returns 403 `account_blocked` | The account was blocked (auto or manual). Unblock it in the admin Users table, or re-seed (`npm run seed` clears blocks). |
| Atlas connection timeout | Add your IP under Network Access; URL-encode special characters in the password. |
| `querySrv ECONNREFUSED _mongodb._tcp.<cluster>.mongodb.net` | Your DNS refuses SRV lookups (common on some ISPs, routers, corporate/VPN DNS, and with Node's `c-ares` resolver on Windows). **Fix: use the standard connection string** — Atlas → Connect → Drivers → *Standard connection string* — which lists the three `ac-xxxxx-shard-00-0N.<cluster>.mongodb.net:27017` hosts directly. This repo's `.env.local` already ships the standard form for that reason. Alternative: change your DNS to `8.8.8.8` / `1.1.1.1`. |
| `querySrv ENOTFOUND` | Typo in the cluster hostname, or the cluster is paused/deleted. |
| Login succeeds (200, cookie set) but every panel bounces back to `/login` in a loop | The Edge middleware and the Node runtime disagreed on `AUTH_SECRET` (Vercel inlines it into the Edge bundle at build time, route handlers read it at request time). Fixed in this version: `middleware.ts` routes using an unsigned read of the cookie and leaves verification to `lib/page-guard.ts` and `lib/guard.ts`, which run in Node. If you still see it, set `AUTH_SECRET` in Vercel → Settings → Environment Variables and **redeploy**. |
| Works locally, breaks on Vercel | Almost always an environment variable that exists locally but not in Vercel (`MONGODB_URI`, `AUTH_SECRET`), or a missing Atlas Network Access rule. Check Deployments → Functions → Logs. |
| Port 3000 busy | `npm run dev -- -p 3001` (and use that port in the browser). |

---

## 15. Verification performed

The delivered build was checked on a real local MongoDB 7.0:

- `npm install` — OK
- `npx tsc --noEmit` — 0 errors
- `npm run build` — OK (all routes compiled)
- `npm run seed` / `npm run diagnose` — 7 accounts, passwords verified, clean monitoring state
- `npm run start` + curl end-to-end:
  - imtiaz `/api/balance` → 200 own balance
  - imtiaz `/api/v1/users/2/balance` → **403 forbidden**
  - imtiaz `/api/v0/users/2/balance` → **200 with shawon's ৳12,000** (leak)
  - imtiaz calling `/api/attack/brute-force` → 403 (role enforced)
  - hacker brute force → 8 failures, auto-block at 5, later requests `403 account_blocked`
  - admin stats/alerts/attackers/timeline returned the IDOR, BRUTE_FORCE and AUTO_BLOCK data
  - admin block `shawon` → shawon login 403 + old-cookie API 403 + `/dashboard` redirect to `/blocked`
  - admin unblock `shawon` → login works again
  - 30 parallel flood requests → FLOOD alert + single race-safe AUTO_BLOCK
  - 3rd IDOR by imtiaz → IDOR auto-block
  - role routing: customer on `/hacker` → 403 page; admin on `/login` → redirect `/admin`
  - all `blocks` audit entries (`admin` and `auto`) present in MongoDB

---

## বাংলা সারসংক্ষেপ (Bengali summary)

**WalletX Sentinel v2** হলো একটি Next.js 15 + MongoDB ভিত্তিক ক্লাসরুম সিকিউরিটি ডেমো, যেখানে
তিনটি আলাদা প্যানেল আছে:

- **কাস্টমার প্যানেল** (`/dashboard`): নিজের ব্যালেন্স, অ্যাকাউন্ট নম্বর, কার্ড, লেনদেন এবং টাকা
  পাঠানোর ফর্ম। অন্য কারো তথ্য পড়ার কোনো উপায় নেই — চেষ্টা করলে `403` আর Sentinel-এ ALERT যায়।
- **হ্যাকার প্যানেল** (`/hacker`): শুধু `attacker` রোলের জন্য। এখান থেকে IDOR (নিরাপদ ও পুরোনো
  দুর্বল endpoint), brute force, flood এবং mass enumeration চালানো যায়; কাঁচা HTTP status ও
  JSON দেখা যায়।
- **অ্যাডমিন প্যানেল** (`/admin`): লাইভ অ্যালার্ট (প্রতি ৩ সেকেন্ডে রিফ্রেশ), অ্যাটাকার প্রোফাইল,
  ট্রাফিক লগ, প্রতি মিনিটের অ্যাটাক চার্ট, ম্যানুয়াল block/unblock এবং থ্রেশহোল্ড অনুযায়ী
  **অটো-ব্লক** (৩টি IDOR / ১০ মিনিট, ৫টি ভুল লগইন / ৫ মিনিট, ২৫টি রিকোয়েস্ট / ১০ সেকেন্ড)।

`/api/v0/users/[id]/balance` ইচ্ছাকৃতভাবে দুর্বল (IDOR/BOLA) — আগে/পরে তুলনা দেখানোর জন্য।
`/api/v1/...` নিরাপদ। ব্লক করা অ্যাকাউন্ট লগইন করতে পারে না এবং সব API-তে
`403 account_blocked` পায়; প্রতিটি ব্লক/আনব্লক `blocks` অডিট লগে লেখা হয়।

চালানোর নিয়ম:

```bash
docker run -d -p 27017:27017 --name walletx-mongo mongo:7   # অথবা লোকাল mongod
npm install
npm run seed
npm run dev
```

লগইন: `imtiaz / 1234` (কাস্টমার), `hacker / hacker123` (অ্যাটাকার), `admin / admin123`
(অ্যাডমিন)। MongoDB Atlas ব্যবহার করতে শুধু `.env.local`-এ `MONGODB_URI` বদলান, তারপর
`npm run seed` চালান।
