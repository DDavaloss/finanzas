import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { suggestCategory } from "@/lib/auto-categorize";
import { applyTransactionBalance } from "@/lib/ledger";
import { matchAccountForNotification, parseBankNotificationPayload } from "@/lib/parsers";
import { Account } from "@/types/finance";

const VALID_SOURCES = new Set(["apple_pay", "sms", "email", "general"]);

export async function POST(req: Request) {
  const db = getDb();

  // Authenticate via Bearer token / x-automation-token OR active web session (simulator)
  const authHeader = req.headers.get("authorization") || "";
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const rawToken =
    bearerMatch?.[1]?.trim() || req.headers.get("x-automation-token")?.trim() || "";

  let tokenRow:
    | { id: number; user_id: number; source: string; default_affect_balance: number }
    | undefined;

  if (rawToken) {
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    tokenRow = db
      .prepare(
        "SELECT id, user_id, source, default_affect_balance FROM automation_tokens WHERE token_hash = ? LIMIT 1"
      )
      .get(tokenHash) as
      | { id: number; user_id: number; source: string; default_affect_balance: number }
      | undefined;

    if (!tokenRow) {
      return NextResponse.json({ error: "Token de automatización inválido" }, { status: 401 });
    }
  } else {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
  }

  let body: {
    source?: string;
    amount?: string | number;
    type?: string;
    merchant?: string;
    description?: string;
    cardName?: string;
    card?: string;
    last4?: string;
    accountId?: number;
    date?: string;
    text?: string;
    subject?: string;
    affectBalance?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const rawSource = body.source || tokenRow?.source || "general";
  const source = (VALID_SOURCES.has(rawSource) ? rawSource : "general") as
    | "apple_pay"
    | "sms"
    | "email"
    | "general";

  const excerpt = [body.subject, body.text, body.merchant, body.amount]
    .filter(Boolean)
    .join(" | ")
    .slice(0, 180);

  const parsed = parseBankNotificationPayload({
    source,
    amount: body.amount,
    type: body.type,
    merchant: body.merchant,
    description: body.description,
    cardName: body.cardName || body.card,
    last4: body.last4,
    date: body.date,
    text: body.text,
    subject: body.subject,
  });

  if (!parsed) {
    db.prepare(
      "INSERT INTO automation_logs (source, status, summary, raw_excerpt) VALUES (?, 'error', ?, ?)"
    ).run(source, "No se pudo detectar un monto válido", excerpt);

    return NextResponse.json(
      { error: "No se pudo detectar un monto válido en el mensaje o notificación." },
      { status: 400 }
    );
  }

  const accounts = db
    .prepare("SELECT * FROM accounts WHERE is_archived = 0 ORDER BY sort_order ASC, id ASC")
    .all() as Account[];

  const matchedAccount = matchAccountForNotification(accounts, {
    accountId: body.accountId ? Number(body.accountId) : undefined,
    last4Hint: parsed.last4Hint,
    bankHint: parsed.bankHint,
    cardNameHint: parsed.cardNameHint,
    source,
  });

  if (!matchedAccount) {
    db.prepare(
      "INSERT INTO automation_logs (source, status, summary, raw_excerpt) VALUES (?, 'error', ?, ?)"
    ).run(source, "No hay cuentas registradas para asignar el movimiento", excerpt);

    return NextResponse.json(
      { error: "No tienes cuentas registradas para asignar el movimiento." },
      { status: 400 }
    );
  }

  // Avoid accidental rapid duplicate from the same webhook within 90 seconds
  const recentDuplicate = db
    .prepare(
      `SELECT id FROM transactions
       WHERE account_id = ?
         AND amount_cents = ?
         AND date = ?
         AND type = ?
         AND source = ?
         AND datetime(created_at) >= datetime('now', '-90 seconds')
       LIMIT 1`
    )
    .get(matchedAccount.id, parsed.amountCents, parsed.date, parsed.type, source) as
    | { id: number }
    | undefined;

  if (recentDuplicate) {
    db.prepare(
      "INSERT INTO automation_logs (source, status, summary, raw_excerpt, transaction_id) VALUES (?, 'duplicate', ?, ?, ?)"
    ).run(
      source,
      `Omitido por duplicado reciente (${parsed.description})`,
      excerpt,
      recentDuplicate.id
    );
    return NextResponse.json({
      ok: true,
      duplicate: true,
      transactionId: recentDuplicate.id,
    });
  }

  const affectBalance =
    body.affectBalance !== undefined
      ? body.affectBalance !== false
      : tokenRow
      ? tokenRow.default_affect_balance === 1
      : true;

  const balanceDeltaCents = affectBalance ? parsed.amountCents : 0;
  const catSuggestion = suggestCategory(db, parsed.description, parsed.merchant, parsed.type);

  const createdId = db.transaction(() => {
    if (balanceDeltaCents > 0) {
      applyTransactionBalance(db, {
        type: parsed.type,
        amountCents: balanceDeltaCents,
        accountId: matchedAccount.id,
        toAccountId: null,
      });
    }

    const res = db
      .prepare(
        `INSERT INTO transactions (
          type, amount_cents, account_id, to_account_id, category_id,
          description, merchant, date, installments_total, installments_current,
          balance_delta_cents, msi_active,
          is_reimbursable, reimbursement_status, reimbursed_by, reimbursed_to_account_id,
          notes, source
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 1, 1, ?, 0, 0, 'none', '', NULL, ?, ?)`
      )
      .run(
        parsed.type,
        parsed.amountCents,
        matchedAccount.id,
        catSuggestion.categoryId,
        parsed.description,
        parsed.merchant,
        parsed.date,
        balanceDeltaCents,
        `Registro automático (${source})`,
        source
      );

    const txId = Number(res.lastInsertRowid);

    if (tokenRow) {
      db.prepare("UPDATE automation_tokens SET last_used_at = datetime('now') WHERE id = ?").run(
        tokenRow.id
      );
    }

    db.prepare(
      "INSERT INTO automation_logs (source, status, summary, raw_excerpt, transaction_id) VALUES (?, 'ok', ?, ?, ?)"
    ).run(
      source,
      `${parsed.type === "income" ? "+" : "-"}${(parsed.amountCents / 100).toFixed(2)} ${matchedAccount.currency} → ${matchedAccount.name} (${parsed.description})`,
      excerpt,
      txId
    );

    return txId;
  })();

  return NextResponse.json(
    {
      ok: true,
      transactionId: createdId,
      account: { id: matchedAccount.id, name: matchedAccount.name },
      parsed,
      category: catSuggestion.categoryName,
      affectBalance,
    },
    { status: 201 }
  );
}
