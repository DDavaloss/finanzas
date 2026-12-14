import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  PENDING_2FA_COOKIE_NAME,
  checkRateLimit,
  clearRateLimit,
  createPending2FAToken,
  createSession,
  getClientIp,
  isHttpsRequest,
  recordFailedAttempt,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";

export async function POST(req: Request) {
  const ip = await getClientIp();
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Demasiados intentos fallidos. Espera ${Math.ceil(
          (limit.retryAfterSeconds || 60) / 60
        )} minutos.`,
      },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds || 60) } }
    );
  }

  let body: { username?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const username = (body.username || "").trim().toLowerCase();
  const password = body.password || "";

  const db = getDb();
  const user = db
    .prepare("SELECT id, username, password_hash, totp_enabled FROM users WHERE username = ?")
    .get(username) as
    | { id: number; username: string; password_hash: string; totp_enabled: number }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailedAttempt(ip);
    return NextResponse.json({ error: "Usuario o contraseña incorrectos." }, { status: 401 });
  }

  clearRateLimit(ip);

  if (user.totp_enabled) {
    const pendingToken = createPending2FAToken(user.id);
    const cookieStore = await cookies();
    const secure = await isHttpsRequest();
    cookieStore.set(PENDING_2FA_COOKIE_NAME, pendingToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 300,
    });
    return NextResponse.json({ ok: true, requires2FA: true });
  }

  const token = await createSession(user.id);
  await setSessionCookie(token);
  return NextResponse.json({ ok: true, requires2FA: false });
}
