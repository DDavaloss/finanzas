import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getTodayIso } from "@/lib/format";
import { applyTransactionBalance, TxType } from "@/lib/ledger";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await context.params;
  const txId = Number(id);
  if (!Number.isInteger(txId) || txId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  let body: {
    installmentsCurrent?: number;
    msiActive?: boolean;
    reimbursementStatus?: "pending" | "paid";
    reimburseToAccountId?: number | null;
    reimbursedBy?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare(
      `SELECT id, type, amount_cents, account_id, description,
              installments_total, installments_current, msi_active,
              is_reimbursable, reimbursement_status, reimbursed_by, reimbursed_to_account_id
       FROM transactions WHERE id = ?`
    )
    .get(txId) as
    | {
        id: number;
        type: TxType;
        amount_cents: number;
        account_id: number;
        description: string;
        installments_total: number;
        installments_current: number;
        msi_active: number;
        is_reimbursable: number;
        reimbursement_status: "none" | "pending" | "paid";
        reimbursed_by: string;
        reimbursed_to_account_id: number | null;
      }
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Movimiento no encontrado" }, { status: 404 });
  }

  const nextCurrent =
    body.installmentsCurrent !== undefined
      ? Math.min(
          existing.installments_total,
          Math.max(1, Math.floor(Number(body.installmentsCurrent)))
        )
      : existing.installments_current;

  const nextActive =
    body.msiActive !== undefined ? (body.msiActive ? 1 : 0) : existing.msi_active;

  const nextReimbStatus =
    body.reimbursementStatus === "paid" || body.reimbursementStatus === "pending"
      ? body.reimbursementStatus
      : existing.reimbursement_status;

  const nextReimbBy =
    body.reimbursedBy !== undefined
      ? body.reimbursedBy.trim().slice(0, 60)
      : existing.reimbursed_by;

  const destId =
    body.reimburseToAccountId !== undefined && body.reimburseToAccountId !== null
      ? Number(body.reimburseToAccountId)
      : null;

  const nextReimbToAccountId =
    destId && Number.isInteger(destId) && destId > 0
      ? destId
      : existing.reimbursed_to_account_id;

  try {
    db.transaction(() => {
      db.prepare(
        `UPDATE transactions
         SET installments_current = ?, msi_active = ?,
             reimbursement_status = ?, reimbursed_by = ?, reimbursed_to_account_id = ?
         WHERE id = ?`
      ).run(
        nextCurrent,
        nextActive,
        nextReimbStatus,
        nextReimbBy,
        nextReimbToAccountId,
        txId
      );

      if (
        existing.type === "expense" &&
        existing.is_reimbursable === 1 &&
        existing.reimbursement_status !== "paid" &&
        nextReimbStatus === "paid" &&
        destId &&
        Number.isInteger(destId) &&
        destId > 0
      ) {
        const srcAcc = db
          .prepare("SELECT exchange_rate FROM accounts WHERE id = ?")
          .get(existing.account_id) as { exchange_rate: number } | undefined;
        const destAcc = db
          .prepare("SELECT exchange_rate FROM accounts WHERE id = ?")
          .get(destId) as { exchange_rate: number } | undefined;
        if (!destAcc) {
          throw new Error("Cuenta de destino para reembolso no encontrada.");
        }

        const creditCents = Math.round(
          (existing.amount_cents * (srcAcc?.exchange_rate || 1)) / (destAcc.exchange_rate || 1)
        );
        applyTransactionBalance(db, {
          type: "income",
          amountCents: creditCents,
          accountId: destId,
          toAccountId: null,
        });

        db.prepare(
          `INSERT INTO transactions (
            type, amount_cents, account_id, to_account_id, category_id,
            description, merchant, date, installments_total, installments_current,
            balance_delta_cents, msi_active,
            is_reimbursable, reimbursement_status, reimbursed_by, reimbursed_to_account_id, notes
          ) VALUES ('income', ?, ?, NULL, NULL, ?, '', ?, 1, 1, ?, 0, 1, 'paid', ?, NULL, '')`
        ).run(
          creditCents,
          destId,
          `Reembolso: ${existing.description}`.slice(0, 120),
          getTodayIso(),
          creditCents,
          nextReimbBy
        );
      }
    })();

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al actualizar movimiento" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await context.params;
  const txId = Number(id);
  if (!Number.isInteger(txId) || txId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const db = getDb();
  const txRow = db
    .prepare(
      "SELECT id, type, amount_cents, balance_delta_cents, account_id, to_account_id FROM transactions WHERE id = ?"
    )
    .get(txId) as
    | {
        id: number;
        type: TxType;
        amount_cents: number;
        balance_delta_cents: number | null;
        account_id: number;
        to_account_id: number | null;
      }
    | undefined;

  if (!txRow) {
    return NextResponse.json({ error: "Movimiento no encontrado" }, { status: 404 });
  }

  const deltaToRevert =
    txRow.balance_delta_cents !== null && txRow.balance_delta_cents !== undefined
      ? txRow.balance_delta_cents
      : txRow.amount_cents;

  db.transaction(() => {
    applyTransactionBalance(db, {
      type: txRow.type,
      amountCents: deltaToRevert,
      accountId: txRow.account_id,
      toAccountId: txRow.to_account_id,
      revert: true,
    });
    db.prepare("DELETE FROM transactions WHERE id = ?").run(txId);
  })();

  return NextResponse.json({ ok: true });
}
