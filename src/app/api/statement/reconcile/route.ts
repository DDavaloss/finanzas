import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { suggestCategory } from "@/lib/auto-categorize";
import { parseBankStatementDocument, StatementMetadata } from "@/lib/parsers";

interface ExistingTxRow {
  id: number;
  type: string;
  amount_cents: number;
  date: string;
  description: string;
  merchant: string;
  account_id: number;
}

interface AccountLookupRow {
  id: number;
  name: string;
  type: string;
  currency: string;
  balance_cents: number;
  institution: string;
  last4: string;
  clabe: string;
}

function findMatchingAccount(
  accounts: AccountLookupRow[],
  metadata: StatementMetadata
): AccountLookupRow | null {
  if (metadata.clabe) {
    const byClabe = accounts.find((a) => a.clabe && a.clabe === metadata.clabe);
    if (byClabe) return byClabe;
  }
  if (metadata.last4) {
    const byLast4 = accounts.find((a) => a.last4 && a.last4 === metadata.last4);
    if (byLast4) return byLast4;
  }
  if (metadata.bank !== "generic") {
    const needle = metadata.bankLabel.toLowerCase();
    const sameBank = accounts.filter(
      (a) =>
        a.institution.toLowerCase().includes(needle) ||
        a.name.toLowerCase().includes(needle)
    );
    if (sameBank.length > 0) {
      return sameBank.find((a) => a.type === "credit") || sameBank[0];
    }
  }
  return null;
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

  let body: { accountId?: number; content?: string; autoDetectAccount?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const content = (body.content || "").trim();
  if (!content) {
    return NextResponse.json(
      { error: "Pega o sube el contenido del estado de cuenta en .md, .csv o texto." },
      { status: 400 }
    );
  }

  const { metadata, rows: parsed } = parseBankStatementDocument(content);
  if (parsed.length === 0) {
    return NextResponse.json(
      {
        error:
          "No se detectaron movimientos válidos. Sube el .md de Openbank, Banorte, Banamex o Santander, una tabla Markdown (| Fecha | Descripción | Monto |) o CSV.",
      },
      { status: 400 }
    );
  }

  const db = getDb();
  const allAccounts = db
    .prepare(
      "SELECT id, name, type, currency, balance_cents, institution, last4, clabe FROM accounts WHERE is_archived = 0"
    )
    .all() as AccountLookupRow[];

  const matchedAccount = findMatchingAccount(allAccounts, metadata);
  const requestedId = Number(body.accountId);
  const effectiveAccount =
    body.autoDetectAccount && matchedAccount
      ? matchedAccount
      : allAccounts.find((a) => a.id === requestedId) || matchedAccount;

  if (!effectiveAccount) {
    return NextResponse.json({ error: "Selecciona una cuenta o tarjeta válida." }, { status: 400 });
  }

  const account = effectiveAccount;
  const accountId = account.id;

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
    metadata,
    matchedAccountId: matchedAccount ? matchedAccount.id : null,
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
