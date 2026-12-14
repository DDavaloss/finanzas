import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createSession, hashPassword, setSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  const db = getDb();
  const count = db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  if (count.c > 0) {
    return NextResponse.json(
      { error: "La cuenta privada ya está configurada. El registro está bloqueado." },
      { status: 403 }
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

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return NextResponse.json(
      { error: "El usuario debe tener entre 3 y 32 caracteres (letras, números, . _ -)." },
      { status: 400 }
    );
  }
  if (password.length < 10) {
    return NextResponse.json(
      { error: "La contraseña debe tener al menos 10 caracteres." },
      { status: 400 }
    );
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)")
    .run(username, passwordHash);

  const token = await createSession(Number(result.lastInsertRowid));
  await setSessionCookie(token);

  return NextResponse.json({ ok: true, username });
}
