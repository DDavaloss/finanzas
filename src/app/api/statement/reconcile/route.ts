import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { suggestCategory } from "@/lib/auto-categorize";
import { parseStatementMarkdown } from "@/lib/parsers";

interface ExistingTxRow {
  id: number;
  type: string;
  amount_cents: number;
  date: string;
  description: string;
  merchant: string;
  account_id: number;
}

function daysBetweenIso(a: string, b: string): number {
  const ta = new Date(`${a}T12:00:00Z`).getTime();
  const tb = new Date(`${b}T12:00:00Z`).getTime();
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 999;
  return Math.abs(Math.round((ta - tb) / (1000 * 60 * 60 * 24)));
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { accountId?: number; content?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const accountId = Number(body.accountId);
  const content = (body.content || "").trim();
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: "Selecciona una cuenta o tarjeta válida." }, { status: 400 });
  }
  if (!content) {
    return NextResponse.json(
      { error: "Pega o sube el contenido del estado de cuenta en .md, .csv o texto." },
      { status: 400 }
    );
  }

  const db = getDb();
  const account = db
    .prepare("SELECT id, name, type, currency, balance_cents FROM accounts WHERE id = ?")
    .get(accountId) as
    | { id: number; name: string; type: string; currency: string; balance_cents: number }
    | undefined;
  if (!account) {
    return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
  }

  const parsed = parseStatementMarkdown(content);
  if (parsed.length === 0) {
    return NextResponse.json(
      {
        error:
          "No se detectaron movimientos válidos. Usa tabla Markdown (| Fecha | Descripción | Monto |), CSV o líneas con fecha + concepto + monto.",
      },
      { status: 400 }
    );
  }

  const dates = parsed.map((r) => r.date).sort();
  const minDateObj = new Date(`${dates[0]}T12:00:00Z`);
  minDateObj.setUTCDate(minDateObj.getUTCDate() - 3);
  const maxDateObj = new Date(`${dates[dates.length - 1]}T12:00:00Z`);
  maxDateObj.setUTCDate(maxDateObj.getUTCDate() + 3);
  const minDate = minDateObj.toISOString().slice(0, 10);
  const maxDate = maxDateObj.toISOString().slice(0, 10);

  const existingRows = db
    .prepare(
      `SELECT id, type, amount_cents, date, description, merchant, account_id
       FROM transactions
       WHERE account_id = ? AND date >= ? AND date <= ?`
    )
    .all(accountId, minDate, maxDate) as ExistingTxRow[];

  const usedExistingIds = new Set<number>();

  let matchedCount = 0;
  let newCount = 0;
  let totalChargesCents = 0;
  let totalCreditsCents = 0;

  const rows = parsed.map((row) => {
    if (row.type === "expense") {
      totalChargesCents += row.amountCents;
    } else {
      totalCreditsCents += row.amountCents;
    }

    const match = existingRows.find((ex) => {
      if (usedExistingIds.has(ex.id)) return false;
      if (ex.amount_cents !== row.amountCents) return false;
      const diff = daysBetweenIso(ex.date, row.date);
      if (diff > 2) return false;
      // Same type, or card_payment/transfer matches income/credit on statement
      if (ex.type === row.type) return true;
      if (row.type === "income" && (ex.type === "card_payment" || ex.type === "transfer")) {
        return true;
      }
      return false;
    });

    if (match) {
      usedExistingIds.add(match.id);
      matchedCount++;
    } else {
      newCount++;
    }

    const suggestion = suggestCategory(db, row.description, row.merchant, row.type);

    return {
      ...row,
      matched: Boolean(match),
      matchedTx: match
        ? { id: match.id, date: match.date, description: match.description }
        : null,
      suggestedCategoryId: suggestion.categoryId,
      suggestedCategoryName: suggestion.categoryName,
    };
  });

  return NextResponse.json({
    account,
    rows,
    summary: {
      totalParsed: rows.length,
      matchedCount,
      newCount,
      totalChargesCents,
      totalCreditsCents,
    },
  });
}
