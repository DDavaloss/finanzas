import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

const VALID_SOURCES = new Set(["apple_pay", "sms", "email", "general"]);

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const db = getDb();
  const tokens = db
    .prepare(
      `SELECT id, label, source, token_prefix, default_affect_balance, last_used_at, created_at
       FROM automation_tokens
       WHERE user_id = ?
       ORDER BY id DESC`
    )
    .all(user.id);

  const logs = db
    .prepare(
      `SELECT id, source, status, summary, raw_excerpt, transaction_id, created_at
       FROM automation_logs
       ORDER BY id DESC
       LIMIT 15`
    )
    .all();

  return NextResponse.json({ tokens, logs });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    label?: string;
    source?: string;
    defaultAffectBalance?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const label = (body.label || "").trim().slice(0, 60);
  const source = body.source && VALID_SOURCES.has(body.source) ? body.source : "general";
  const defaultAffectBalance = body.defaultAffectBalance !== false ? 1 : 0;

  if (!label) {
    return NextResponse.json({ error: "Ingresa un nombre para el token." }, { status: 400 });
  }

  const rawToken = `fin_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const tokenPrefix = `${rawToken.slice(0, 10)}...${rawToken.slice(-4)}`;

  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO automation_tokens (user_id, label, source, token_hash, token_prefix, default_affect_balance)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(user.id, label, source, tokenHash, tokenPrefix, defaultAffectBalance);

  db.prepare(
    "INSERT INTO security_logs (user_id, action, details) VALUES (?, 'AUTOMATION_TOKEN_CREATE', ?)"
  ).run(user.id, `Token creado: ${label} (${source})`);

  const created = db
    .prepare(
      `SELECT id, label, source, token_prefix, default_affect_balance, last_used_at, created_at
       FROM automation_tokens WHERE id = ?`
    )
    .get(Number(res.lastInsertRowid));

  return NextResponse.json({ token: created, rawToken }, { status: 201 });
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const db = getDb();
  db.prepare("DELETE FROM automation_tokens WHERE id = ? AND user_id = ?").run(id, user.id);

  return NextResponse.json({ ok: true });
}
