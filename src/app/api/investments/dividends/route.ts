import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getTodayIso } from "@/lib/format";
import { applyTransactionBalance } from "@/lib/ledger";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    accountId?: number;
    positionId?: number | null;
    ticker?: string;
    grossAmount?: number | string;
    taxWithheld?: number | string;
    currency?: string;
    payDate?: string;
    notes?: string;
    recordAsIncome?: boolean;
    affectBalance?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const accountId = Number(body.accountId);
  const positionId =
    body.positionId !== undefined && body.positionId !== null && Number(body.positionId) > 0
      ? Number(body.positionId)
      : null;
  const ticker = (body.ticker || "").trim().toUpperCase().slice(0, 20);
  const grossAmount = Number(body.grossAmount);
  const taxWithheld = Math.max(0, Number(body.taxWithheld) || 0);
  const currency = (body.currency || "MXN").trim().toUpperCase().slice(0, 6);
  const payDate =
    body.payDate && /^\d{4}-\d{2}-\d{2}$/.test(body.payDate.trim())
      ? body.payDate.trim()
      : getTodayIso();
  const notes = (body.notes || "").trim().slice(0, 160);

  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: "Selecciona una cuenta válida." }, { status: 400 });
  }
  if (!ticker) {
    return NextResponse.json({ error: "Ingresa el ticker o emisora." }, { status: 400 });
  }
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
    return NextResponse.json({ error: "El monto bruto del dividendo debe ser mayor a 0." }, { status: 400 });
  }
  if (taxWithheld > grossAmount) {
    return NextResponse.json({ error: "La retención de ISR no puede superar el monto bruto." }, { status: 400 });
  }

  const grossCents = Math.round(grossAmount * 100);
  const taxCents = Math.round(taxWithheld * 100);
  const netCents = Math.max(0, grossCents - taxCents);

  const db = getDb();
  const acc = db.prepare("SELECT id FROM accounts WHERE id = ?").get(accountId);
  if (!acc) {
    return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
  }

  let createdId = 0;
  db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO investment_dividends (
          account_id, position_id, ticker, gross_amount_cents, tax_withheld_cents,
          net_amount_cents, currency, pay_date, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(accountId, positionId, ticker, grossCents, taxCents, netCents, currency, payDate, notes);
    createdId = Number(res.lastInsertRowid);

    if (body.recordAsIncome && netCents > 0) {
      const cat = db
        .prepare(
          "SELECT id FROM categories WHERE type = 'income' AND LOWER(name) LIKE '%dividendo%' LIMIT 1"
        )
        .get() as { id: number } | undefined;

      const affectBalance = body.affectBalance !== false;
      const balanceDeltaCents = affectBalance ? netCents : 0;

      if (affectBalance) {
        applyTransactionBalance(db, {
          type: "income",
          amountCents: netCents,
          accountId,
          toAccountId: null,
        });
      }

      db.prepare(
        `INSERT INTO transactions (
          type, amount_cents, account_id, to_account_id, category_id,
          description, merchant, date, installments_total, installments_current,
          balance_delta_cents, msi_active, notes, source
        ) VALUES ('income', ?, ?, NULL, ?, ?, ?, ?, 1, 1, ?, 0, ?, 'manual')`
      ).run(
        netCents,
        accountId,
        cat?.id || null,
        `Dividendo ${ticker}`,
        ticker,
        payDate,
        balanceDeltaCents,
        notes || (taxCents > 0 ? `Bruto $${(grossCents / 100).toFixed(2)} - ISR $${(taxCents / 100).toFixed(2)}` : "")
      );
    }
  })();

  const created = db.prepare("SELECT * FROM investment_dividends WHERE id = ?").get(createdId);
  return NextResponse.json({ dividend: created }, { status: 201 });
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
  const res = db.prepare("DELETE FROM investment_dividends WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Dividendo no encontrado" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
