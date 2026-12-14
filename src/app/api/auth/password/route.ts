import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  createSession,
  getSessionUser,
  hashPassword,
  revokeAllUserSessions,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { currentPassword?: string; newPassword?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  if (!body.newPassword || body.newPassword.length < 10) {
    return NextResponse.json(
      { error: "La nueva contraseña debe tener al menos 10 caracteres." },
      { status: 400 }
    );
  }

  const db = getDb();
  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(user.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(body.currentPassword || "", row.password_hash)) {
    return NextResponse.json({ error: "Contraseña actual incorrecta." }, { status: 401 });
  }

  const nextHash = hashPassword(body.newPassword);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(nextHash, user.id);

  // Revoke all old sessions and issue a fresh one
  revokeAllUserSessions(user.id);
  const newToken = await createSession(user.id);
  await setSessionCookie(newToken);

  return NextResponse.json({ ok: true });
}
