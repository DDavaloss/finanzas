import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { detectBankColor } from "@/lib/bank-colors";

function sanitizeRefInput(raw?: string): string {
  return (raw || "")
    .replace(/[^0-9/]/g, "")
    .replace(/\/{2,}/g, "/")
    .replace(/^\/|\/$/g, "")
    .slice(0, 22);
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const db = getDb();
  const externalAccounts = db
    .prepare(
      "SELECT id, person_name, bank_name, ref_type, last3, clabe_ref, card_ref, color FROM external_accounts ORDER BY person_name ASC, id DESC"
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
    clabeRef?: string;
    cardRef?: string;
    color?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const personName = (body.personName || "").trim().slice(0, 80);
  const bankName = (body.bankName || "").trim().slice(0, 60);
  const clabeRef = sanitizeRefInput(body.clabeRef);
  const cardRef = sanitizeRefInput(body.cardRef);

  if (!personName) {
    return NextResponse.json(
      { error: "Ingresa el nombre de la persona." },
      { status: 400 }
    );
  }
  if (!bankName) {
    return NextResponse.json({ error: "Ingresa el banco." }, { status: 400 });
  }
  if (!clabeRef && !cardRef) {
    return NextResponse.json(
      { error: "Ingresa la CLABE interbancaria, el número de tarjeta o ambos (ej. 299 o 7013/086)." },
      { status: 400 }
    );
  }
  if (clabeRef && clabeRef.replace(/\D/g, "").length < 3) {
    return NextResponse.json(
      { error: "En CLABE ingresa al menos los últimos 3 dígitos." },
      { status: 400 }
    );
  }
  if (cardRef && cardRef.replace(/\D/g, "").length < 3) {
    return NextResponse.json(
      { error: "En Tarjeta ingresa al menos los últimos 3 dígitos." },
      { status: 400 }
    );
  }

  const refType = clabeRef ? "clabe" : "card";
  const last3 = (clabeRef || cardRef).replace(/\D/g, "").slice(-3);
  const color = /^#[0-9a-fA-F]{6}$/.test(body.color || "")
    ? body.color!
    : detectBankColor(bankName) || "#0ea5e9";

  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO external_accounts (person_name, bank_name, ref_type, last3, clabe_ref, card_ref, color)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(personName, bankName, refType, last3, clabeRef, cardRef, color);

  const created = db
    .prepare(
      "SELECT id, person_name, bank_name, ref_type, last3, clabe_ref, card_ref, color FROM external_accounts WHERE id = ?"
    )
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
