import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  PENDING_2FA_COOKIE_NAME,
  checkRateLimit,
  clearRateLimit,
  createSession,
  getClientIp,
  recordFailedAttempt,
  setSessionCookie,
  verifyPending2FAToken,
  verifyTotpCode,
} from "@/lib/auth";

export async function POST(req: Request) {
  const ip = await getClientIp();
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Demasiados intentos fallidos. Intenta más tarde." },
      { status: 429 }
    );
  }

  const cookieStore = await cookies();
  const pendingToken = cookieStore.get(PENDING_2FA_COOKIE_NAME)?.value;
  if (!pendingToken) {
    return NextResponse.json(
      { error: "Sesión de verificación expirada. Inicia sesión nuevamente." },
      { status: 401 }
    );
  }

  const userId = verifyPending2FAToken(pendingToken);
  if (!userId) {
    cookieStore.delete(PENDING_2FA_COOKIE_NAME);
    return NextResponse.json(
      { error: "Token de verificación inválido o expirado." },
      { status: 401 }
    );
  }

  let body: { code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Código inválido" }, { status: 400 });
  }

  const db = getDb();
  const user = db
    .prepare("SELECT id, totp_secret, totp_enabled FROM users WHERE id = ?")
    .get(userId) as { id: number; totp_secret: string | null; totp_enabled: number } | undefined;

  if (!user || !user.totp_enabled || !user.totp_secret) {
    return NextResponse.json({ error: "2FA no configurado" }, { status: 400 });
  }

  if (!verifyTotpCode(user.totp_secret, body.code || "")) {
    recordFailedAttempt(ip);
    return NextResponse.json({ error: "Código 2FA incorrecto." }, { status: 401 });
  }

  clearRateLimit(ip);
  cookieStore.delete(PENDING_2FA_COOKIE_NAME);
  const token = await createSession(user.id);
  await setSessionCookie(token);

  return NextResponse.json({ ok: true });
}
