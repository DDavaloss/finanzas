import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { orderedIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  if (!Array.isArray(body.orderedIds) || body.orderedIds.length === 0) {
    return NextResponse.json({ error: "Lista de orden inválida" }, { status: 400 });
  }

  const ids = body.orderedIds.map((v) => Number(v));
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    return NextResponse.json({ error: "IDs inválidos" }, { status: 400 });
  }

  const db = getDb();
  const updateStmt = db.prepare("UPDATE accounts SET sort_order = ? WHERE id = ?");
  db.transaction(() => {
    ids.forEach((id, idx) => {
      updateStmt.run(idx, id);
    });
  })();

  return NextResponse.json({ ok: true });
}
