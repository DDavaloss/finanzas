import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { parseMoneyToCents, getTodayIso } from "@/lib/format";
import { applyTransactionBalance, TxType } from "@/lib/ledger";

const VALID_TYPES = new Set<TxType>(["expense", "income", "transfer", "card_payment"]);

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const month = url.searchParams.get("month"); // YYYY-MM
  const type = url.searchParams.get("type");
  const accountId = url.searchParams.get("accountId");
  const reimbursable = url.searchParams.get("reimbursable");
  const search = (url.searchParams.get("search") || "").trim();
  const limit = Math.min(Number(url.searchParams.get("limit") || 100), 500);

  const conditions: string[] = [];
  const args: Array<string | number> = [];

  if (month && /^\d{4}-\d{2}$/.test(month)) {
    conditions.push("t.date LIKE ?");
    args.push(`${month}-%`);
  }
  if (type && VALID_TYPES.has(type as TxType)) {
    conditions.push("t.type = ?");
    args.push(type);
  }
  if (accountId && Number.isInteger(Number(accountId))) {
    conditions.push("(t.account_id = ? OR t.to_account_id = ?)");
    args.push(Number(accountId), Number(accountId));
  }
  if (reimbursable === "pending") {
    conditions.push("t.is_reimbursable = 1 AND t.reimbursement_status = 'pending'");
  } else if (reimbursable === "third_party") {
    conditions.push("t.is_reimbursable = 1");
  } else if (reimbursable === "own") {
    conditions.push("t.is_reimbursable = 0");
  }
  if (search) {
    conditions.push("(t.description LIKE ? OR t.merchant LIKE ? OR t.notes LIKE ? OR t.reimbursed_by LIKE ?)");
    const like = `%${search}%`;
    args.push(like, like, like, like);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  args.push(limit);

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT t.*,
              a.name as account_name, a.type as account_type, a.color as account_color, a.last4 as account_last4,
              a.currency as account_currency, a.exchange_rate as account_exchange_rate,
              a.card_image as account_card_image,
              ta.name as to_account_name, ta.type as to_account_type,
              ea.person_name as external_person_name, ea.bank_name as external_bank_name,
              ea.ref_type as external_ref_type, ea.last3 as external_last3,
              ea.clabe_ref as external_clabe_ref, ea.card_ref as external_card_ref,
              ea.color as external_color,
              c.name as category_name, c.color as category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN external_accounts ea ON ea.id = t.external_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       ${where}
       ORDER BY t.date DESC, t.id DESC
       LIMIT ?`
    )
    .all(...args);

  return NextResponse.json({ transactions: rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    type?: TxType;
    amount?: string | number;
    accountId?: number;
    toAccountId?: number | null;
    externalAccountId?: number | null;
    categoryId?: number | null;
    description?: string;
    merchant?: string;
    date?: string;
    installmentsTotal?: number;
    installmentsCurrent?: number;
    msiDebtMode?: "full" | "remaining" | "already_included";
    affectBalance?: boolean;
    isReimbursable?: boolean;
    reimbursementStatus?: "none" | "pending" | "paid";
    reimbursedBy?: string;
    reimburseToAccountId?: number | null;
    notes?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const type = body.type;
  if (!type || !VALID_TYPES.has(type)) {
    return NextResponse.json({ error: "Tipo de movimiento inválido." }, { status: 400 });
  }

  const amountCents = body.amount !== undefined ? parseMoneyToCents(body.amount) : null;
  if (!amountCents) {
    return NextResponse.json({ error: "Monto inválido. Debe ser mayor a 0." }, { status: 400 });
  }

  const accountId = Number(body.accountId);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: "Selecciona una cuenta o tarjeta válida." }, { status: 400 });
  }

  const externalAccountId =
    type === "transfer" && body.externalAccountId ? Number(body.externalAccountId) : null;
  const toAccountId =
    type === "card_payment" || (type === "transfer" && !externalAccountId)
      ? Number(body.toAccountId)
      : null;
  if (type === "card_payment" && (!toAccountId || toAccountId === accountId)) {
    return NextResponse.json(
      { error: "Selecciona una tarjeta de destino diferente a la cuenta origen." },
      { status: 400 }
    );
  }
  if (type === "transfer" && !externalAccountId && (!toAccountId || toAccountId === accountId)) {
    return NextResponse.json(
      { error: "Selecciona una cuenta de destino diferente a la de origen o una cuenta externa." },
      { status: 400 }
    );
  }

  const description = (body.description || "").trim().slice(0, 120);
  if (!description) {
    return NextResponse.json({ error: "Agrega una descripción." }, { status: 400 });
  }

  const date = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : getTodayIso();
  const categoryId = body.categoryId ? Number(body.categoryId) : null;
  const merchant = (body.merchant || "").trim().slice(0, 80);
  const notes = (body.notes || "").trim().slice(0, 300);
  const installmentsTotal =
    body.installmentsTotal && body.installmentsTotal >= 1 && body.installmentsTotal <= 48
      ? Math.floor(body.installmentsTotal)
      : 1;
  const installmentsCurrent =
    installmentsTotal > 1 && body.installmentsCurrent
      ? Math.min(installmentsTotal, Math.max(1, Math.floor(body.installmentsCurrent)))
      : 1;

  const affectBalance = body.affectBalance !== false;
  let balanceDeltaCents = affectBalance ? amountCents : 0;
  if (affectBalance && type === "expense" && installmentsTotal > 1) {
    const mode = body.msiDebtMode || (installmentsCurrent > 1 ? "already_included" : "full");
    if (mode === "already_included") {
      balanceDeltaCents = 0;
    } else if (mode === "remaining") {
      const remainingMonths = installmentsTotal - installmentsCurrent + 1;
      balanceDeltaCents = Math.round((amountCents * remainingMonths) / installmentsTotal);
    } else {
      balanceDeltaCents = amountCents;
    }
  }
  const msiActive = installmentsTotal > 1 ? 1 : 0;

  let isReimbursableInt = 0;
  let reimbStatus: "none" | "pending" | "paid" = "none";
  let reimbursedBy = "";
  let reimbursedToAccountId: number | null = null;

  if (type === "expense" && body.isReimbursable) {
    isReimbursableInt = 1;
    reimbStatus = body.reimbursementStatus === "paid" ? "paid" : "pending";
    reimbursedBy = (body.reimbursedBy || "").trim().slice(0, 60);
    if (reimbStatus === "paid" && body.reimburseToAccountId) {
      const destId = Number(body.reimburseToAccountId);
      if (Number.isInteger(destId) && destId > 0) {
        reimbursedToAccountId = destId;
      }
    }
  } else if (type === "income" && body.isReimbursable) {
    isReimbursableInt = 1;
    reimbStatus = "paid";
    reimbursedBy = (body.reimbursedBy || "").trim().slice(0, 60);
  }

  const db = getDb();

  try {
    const createdId = db.transaction(() => {
      applyTransactionBalance(db, {
        type,
        amountCents: balanceDeltaCents,
        accountId,
        toAccountId,
      });

      const res = db
        .prepare(
          `INSERT INTO transactions (
            type, amount_cents, account_id, to_account_id, external_account_id, category_id,
            description, merchant, date, installments_total, installments_current,
            balance_delta_cents, msi_active,
            is_reimbursable, reimbursement_status, reimbursed_by, reimbursed_to_account_id, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          type,
          amountCents,
          accountId,
          toAccountId,
          externalAccountId,
          categoryId,
          description,
          merchant,
          date,
          installmentsTotal,
          installmentsCurrent,
          balanceDeltaCents,
          msiActive,
          isReimbursableInt,
          reimbStatus,
          reimbursedBy,
          reimbursedToAccountId,
          notes
        );

      if (
        type === "expense" &&
        isReimbursableInt === 1 &&
        reimbStatus === "paid" &&
        reimbursedToAccountId
      ) {
        const srcAcc = db
          .prepare("SELECT exchange_rate FROM accounts WHERE id = ?")
          .get(accountId) as { exchange_rate: number } | undefined;
        const destAcc = db
          .prepare("SELECT exchange_rate FROM accounts WHERE id = ?")
          .get(reimbursedToAccountId) as { exchange_rate: number } | undefined;
        if (!destAcc) {
          throw new Error("Cuenta de destino para reembolso no encontrada.");
        }
        const creditCents = Math.round(
          (amountCents * (srcAcc?.exchange_rate || 1)) / (destAcc.exchange_rate || 1)
        );
        applyTransactionBalance(db, {
          type: "income",
          amountCents: creditCents,
          accountId: reimbursedToAccountId,
          toAccountId: null,
        });
        db.prepare(
          `INSERT INTO transactions (
            type, amount_cents, account_id, to_account_id, category_id,
            description, merchant, date, installments_total, installments_current,
            balance_delta_cents, msi_active,
            is_reimbursable, reimbursement_status, reimbursed_by, reimbursed_to_account_id, notes
          ) VALUES ('income', ?, ?, NULL, NULL, ?, ?, ?, 1, 1, ?, 0, 1, 'paid', ?, NULL, ?)`
        ).run(
          creditCents,
          reimbursedToAccountId,
          `Reembolso: ${description}`.slice(0, 120),
          merchant,
          date,
          creditCents,
          reimbursedBy,
          notes
        );
      }

      return Number(res.lastInsertRowid);
    })();

    const created = db
      .prepare(
        `SELECT t.*,
                a.name as account_name, a.type as account_type, a.color as account_color, a.last4 as account_last4,
                a.currency as account_currency, a.exchange_rate as account_exchange_rate,
                a.card_image as account_card_image,
                ta.name as to_account_name, ta.type as to_account_type,
                ea.person_name as external_person_name, ea.bank_name as external_bank_name,
                ea.ref_type as external_ref_type, ea.last3 as external_last3,
                ea.clabe_ref as external_clabe_ref, ea.card_ref as external_card_ref,
                ea.color as external_color,
                c.name as category_name, c.color as category_color
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id
         LEFT JOIN accounts ta ON ta.id = t.to_account_id
         LEFT JOIN external_accounts ea ON ea.id = t.external_account_id
         LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.id = ?`
      )
      .get(createdId);

    return NextResponse.json({ transaction: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al guardar movimiento" },
      { status: 400 }
    );
  }
}
