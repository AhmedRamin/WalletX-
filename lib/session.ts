/**
 * Session helpers shared by Node route handlers and the Edge middleware.
 * Only Web-standard APIs are used (crypto.subtle, atob/btoa, TextEncoder),
 * so this exact file runs in both runtimes — exactly like v1.
 */

export const SESSION_COOKIE = "walletx_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

export type Role = "user" | "attacker" | "admin";

export type SessionPayload = {
  uid: number;
  username: string;
  role: Role;
  exp: number;
};

const encoder = new TextEncoder();

function getSecret(): string {
  return process.env.AUTH_SECRET?.trim() || "walletx_insecure_dev_secret";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function hmac(value: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return new Uint8Array(signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signSession(payload: SessionPayload): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = toBase64Url(await hmac(body));
  return `${body}.${signature}`;
}

export async function verifySession(value: string | undefined | null): Promise<SessionPayload | null> {
  if (!value) return null;
  const [body, signature] = value.split(".");
  if (!body || !signature) return null;

  const expected = toBase64Url(await hmac(body));
  if (!timingSafeEqual(expected, signature)) return null;

  return readPayload(body);
}

/**
 * Read the cookie payload WITHOUT checking the signature.
 *
 * Used only by the Edge middleware to decide which panel to render. It is not
 * an authorization check: on Vercel the Edge bundle inlines `AUTH_SECRET` at
 * build time while route handlers/handlers read it at request time, and the
 * two can disagree. When that happens a perfectly valid cookie must still be
 * able to navigate, otherwise every panel bounces back to /login (a redirect
 * loop). Safety comes from the real checks further in:
 *   - lib/page-guard.ts verifies the signature in the Node runtime on every
 *     page render (`getCurrentUser` -> `verifySession`),
 *   - lib/guard.ts re-reads the role AND the block flag from MongoDB on every
 *     API request.
 * A forged role here therefore buys a redirect into a page that immediately
 * rejects it, never any data.
 */
export function readSessionUnsigned(value: string | undefined | null): SessionPayload | null {
  if (!value) return null;
  const [body] = value.split(".");
  if (!body) return null;
  return readPayload(body);
}

function readPayload(body: string): SessionPayload | null {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as SessionPayload;
    if (!parsed || typeof parsed.uid !== "number" || typeof parsed.exp !== "number") return null;
    if (parsed.exp * 1000 < Date.now()) return null;
    if (parsed.role !== "user" && parsed.role !== "attacker" && parsed.role !== "admin") return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Landing page for each role — used by login, middleware and the root page. */
export function homeForRole(role: Role): string {
  if (role === "admin") return "/admin";
  if (role === "attacker") return "/hacker";
  return "/dashboard";
}
