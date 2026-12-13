import type { ObjectId } from "mongodb";
import type { Role } from "./session";

export type { Role };

/** users collection */
export type AppUser = {
  _id?: ObjectId;
  id: number;
  username: string;
  name: string;
  passwordHash: string;
  role: Role;
  balance: number;
  accountNumber: string;
  cardLast4: string;
  isBlocked: boolean;
  blockedAt: Date | null;
  blockedReason: string | null;
  blockedBy: string | null;
  /** Set on every admin unblock; auto-block counters restart from here. */
  lastUnblockedAt?: Date | null;
  createdAt: Date;
};

/** A user object that is safe to send to the browser. */
export type PublicUser = Omit<AppUser, "passwordHash" | "_id">;

export type Transaction = {
  _id?: ObjectId;
  id: number;
  fromUserId: number;
  toUserId: number;
  fromUsername: string;
  toUsername: string;
  amount: number;
  note: string;
  createdAt: Date;
};

export type AttackType = "IDOR" | "BRUTE_FORCE" | "FLOOD";
/** Alerts carry one extra type: the sentinel's own auto-block event. */
export type AlertType = AttackType | "AUTO_BLOCK";
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM";

/** alerts collection */
export type Alert = {
  _id?: ObjectId;
  type: AlertType;
  severity: Severity;
  actorUsername: string;
  actorIp: string;
  endpoint: string;
  method: string;
  detail: string;
  blocked: boolean;
  createdAt: Date;
  /** 15-second dedupe bucket — the unique index uses this to collapse spam. */
  timeBucket?: number;
};

/** requests collection — one row per API call the demo cares about. */
export type RequestLog = {
  _id?: ObjectId;
  actorUsername: string;
  /** For login attempts: the username that was tried (may differ from actor). */
  attemptedUsername?: string;
  actorIp: string;
  endpoint: string;
  method: string;
  status: number;
  isAttack: boolean;
  attackType: AttackType | null;
  /** True when the request was refused because the account is blocked or the
   *  secure endpoint rejected it. */
  blocked: boolean;
  createdAt: Date;
};

/** blocks collection — audit trail of every block / unblock. */
export type BlockEntry = {
  _id?: ObjectId;
  username: string;
  action: "block" | "unblock";
  reason: string;
  by: string;
  source: "admin" | "auto";
  createdAt: Date;
};
