import crypto from "crypto";
import fs from "fs";
import path from "path";
import { cookies, headers } from "next/headers";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { getDb } from "./db";

export const SESSION_COOKIE_NAME = "finanzas_session";
export const PENDING_2FA_COOKIE_NAME = "finanzas_pending_2fa";
const SESSION_TTL_DAYS = 7;
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export interface AuthUser {
  id: number;
  username: string;
  totpEnabled: boolean;
}

function getAuthSecret(): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32) {
    return process.env.AUTH_SECRET;
  }
  const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "finanzas.db");
  const secretFile = path.join(path.dirname(dbPath), ".auth_secret");
  try {
    if (fs.existsSync(secretFile)) {
      return fs.readFileSync(secretFile, "utf8").trim();
    }
    const generated = crypto.randomBytes(48).toString("hex");
    fs.mkdirSync(path.dirname(secretFile), { recursive: true, mode: 0o700 });
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.createHash("sha256").update(process.cwd() + "finanzas-fallback").digest("hex");
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export async function getClientIp(): Promise<string> {
  const h = await headers();
  const cfIp = h.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return h.get("x-real-ip")?.trim() || "127.0.0.1";
}

export async function isHttpsRequest(): Promise<boolean> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return process.env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_COOKIE !== "true";
}

export function checkRateLimit(ip: string): { allowed: boolean; retryAfterSeconds?: number } {
  const db = getDb();
  const row = db
    .prepare("SELECT attempts, locked_until FROM login_attempts WHERE ip = ?")
    .get(ip) as { attempts: number; locked_until: string | null } | undefined;

  if (!row || !row.locked_until) {
    return { allowed: true };
  }

  const lockedUntil = new Date(row.locked_until).getTime();
  const now = Date.now();
  if (lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((lockedUntil - now) / 1000),
    };
  }

  db.prepare("DELETE FROM login_attempts WHERE ip = ?").run(ip);
  return { allowed: true };
}

export function recordFailedAttempt(ip: string): void {
  const db = getDb();
  const row = db
    .prepare("SELECT attempts FROM login_attempts WHERE ip = ?")
    .get(ip) as { attempts: number } | undefined;

  const nextAttempts = (row?.attempts ?? 0) + 1;
  const lockedUntil =
    nextAttempts >= MAX_LOGIN_ATTEMPTS
      ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
      : null;

  db.prepare(`
    INSERT INTO login_attempts (ip, attempts, locked_until, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(ip) DO UPDATE SET
      attempts = excluded.attempts,
      locked_until = excluded.locked_until,
      updated_at = datetime('now')
  `).run(ip, nextAttempts, lockedUntil);
}

export function clearRateLimit(ip: string): void {
  const db = getDb();
  db.prepare("DELETE FROM login_attempts WHERE ip = ?").run(ip);
}

export async function createSession(userId: number): Promise<string> {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const h = await headers();
  const ua = (h.get("user-agent") || "").slice(0, 255);
  const ip = await getClientIp();

  db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  db.prepare(`
    INSERT INTO sessions (user_id, token_hash, user_agent, ip_address, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, tokenHash, ua, ip, expiresAt);

  return token;
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  const secure = await isHttpsRequest();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete(PENDING_2FA_COOKIE_NAME);
}

export async function getSessionUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const db = getDb();
  const tokenHash = sha256(token);
  const row = db
    .prepare(`
      SELECT u.id, u.username, u.totp_enabled, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as
    | { id: number; username: string; totp_enabled: number; expires_at: string }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    totpEnabled: Boolean(row.totp_enabled),
  };
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const db = getDb();
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  }
  await clearSessionCookie();
}

export function revokeAllUserSessions(userId: number): void {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

export function createPending2FAToken(userId: number): string {
  const exp = Date.now() + 5 * 60 * 1000; // 5 minutes
  const payload = `${userId}.${exp}`;
  const sig = crypto.createHmac("sha256", getAuthSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifyPending2FAToken(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userIdStr, expStr, sig] = parts;
  const payload = `${userIdStr}.${expStr}`;
  const expectedSig = crypto.createHmac("sha256", getAuthSecret()).update(payload).digest("hex");
  const sigBuf = Buffer.from(sig, "hex");
  const expectedBuf = Buffer.from(expectedSig, "hex");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  if (Date.now() > Number(expStr)) return null;
  const userId = Number(userIdStr);
  return Number.isInteger(userId) && userId > 0 ? userId : null;
}

export async function generateTotpSetup(username: string): Promise<{
  secret: string;
  otpauthUri: string;
  qrDataUrl: string;
}> {
  const secretObj = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: "Finanzas (gastos.ddavalos.me)",
    label: username,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: secretObj,
  });

  const otpauthUri = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 240,
    margin: 2,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  return {
    secret: secretObj.base32,
    otpauthUri,
    qrDataUrl,
  };
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  const cleanCode = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleanCode)) return false;
  const totp = new OTPAuth.TOTP({
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  const delta = totp.validate({ token: cleanCode, window: 1 });
  return delta !== null;
}
