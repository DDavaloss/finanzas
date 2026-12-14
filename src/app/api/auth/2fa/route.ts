import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  generateTotpSetup,
  getSessionUser,
  verifyPassword,
  verifyTotpCode,
} from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const setup = await generateTotpSetup(user.username);
  const db = getDb();
  // Store secret temporarily until verified and enabled
  db.prepare("UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?").run(
    setup.secret,
    user.id
  );

  return NextResponse.json({
    secret: setup.secret,
    qrDataUrl: setup.qrDataUrl,
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare("SELECT totp_secret FROM users WHERE id = ?")
    .get(user.id) as { totp_secret: string | null } | undefined;

  if (!row?.totp_secret) {
    return NextResponse.json(
      { error: "Primero genera el código QR de 2FA." },
      { status: 400 }
    );
  }

  if (!verifyTotpCode(row.totp_secret, body.code || "")) {
    return NextResponse.json({ error: "Código de 6 dígitos incorrecto." }, { status: 400 });
  }

  db.prepare("UPDATE users SET totp_enabled = 1 WHERE id = ?").run(user.id);
  return NextResponse.json({ ok: true, totpEnabled: true });
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(user.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(body.password || "", row.password_hash)) {
    return NextResponse.json({ error: "Contraseña incorrecta." }, { status: 401 });
  }

  db.prepare("UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?").run(user.id);
  return NextResponse.json({ ok: true, totpEnabled: false });
}
