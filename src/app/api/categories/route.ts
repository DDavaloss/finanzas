import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const db = getDb();
  const categories = db
    .prepare("SELECT * FROM categories ORDER BY type ASC, is_default DESC, name ASC")
    .all();

  return NextResponse.json({ categories });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { name?: string; type?: string; color?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const name = (body.name || "").trim().slice(0, 40);
  const type = body.type === "income" ? "income" : "expense";
  const color = /^#[0-9a-fA-F]{6}$/.test(body.color || "") ? body.color! : "#64748b";

  if (!name) {
    return NextResponse.json({ error: "Nombre de categoría requerido." }, { status: 400 });
  }

  const db = getDb();
  const result = db
    .prepare("INSERT INTO categories (name, type, icon, color, is_default) VALUES (?, ?, 'tag', ?, 0)")
    .run(name, type, color);

  const category = db
    .prepare("SELECT * FROM categories WHERE id = ?")
    .get(Number(result.lastInsertRowid));

  return NextResponse.json({ category }, { status: 201 });
}
