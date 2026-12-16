import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const db = getDb();
  const externalAccounts = db
    .prepare(
      "SELECT id, person_name, bank_name, ref_type, last3 FROM external_accounts ORDER BY person_name ASC, id DESC"
    )
    .all();

  return NextResponse.json({ externalAccounts });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    personName?: string;
    bankName?: string;
    refType?: string;
    last3?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const personName = (body.personName || "").trim().slice(0, 80);
  const bankName = (body.bankName || "").trim().slice(0, 60);
  const refType = body.refType === "card" ? "card" : "clabe";
  const last3 = (body.last3 || "").replace(/\D/g, "").slice(-3);

  if (!personName) {
    return NextResponse.json(
      { error: "Ingresa el nombre de la persona." },
      { status: 400 }
    );
  }
  if (!bankName) {
    return NextResponse.json({ error: "Ingresa el banco." }, { status: 400 });
  }
  if (last3.length !== 3) {
    return NextResponse.json(
      { error: "Ingresa los últimos 3 dígitos de la CLABE o tarjeta." },
      { status: 400 }
    );
  }

  const db = getDb();
  const res = db
    .prepare(
      "INSERT INTO external_accounts (person_name, bank_name, ref_type, last3) VALUES (?, ?, ?, ?)"
    )
    .run(personName, bankName, refType, last3);

  const created = db
    .prepare("SELECT id, person_name, bank_name, ref_type, last3 FROM external_accounts WHERE id = ?")
    .get(Number(res.lastInsertRowid));

  return NextResponse.json({ externalAccount: created }, { status: 201 });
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
  db.prepare("UPDATE transactions SET external_account_id = NULL WHERE external_account_id = ?").run(id);
  db.prepare("DELETE FROM external_accounts WHERE id = ?").run(id);

  return NextResponse.json({ ok: true });
}
