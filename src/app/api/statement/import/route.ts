import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { applyTransactionBalance } from "@/lib/ledger";
import { getTodayIso } from "@/lib/format";
import { getStatementReminderInfo } from "@/lib/mx-calendar";

interface ImportItemInput {
  date: string;
  type: "expense" | "income";
  amountCents: number;
  description: string;
  merchant?: string;
  categoryId?: number | null;
  installmentsTotal?: number;
  installmentsCurrent?: number;
  isReimbursable?: boolean;
  reimbursedBy?: string;
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    accountId?: number;
    affectBalance?: boolean;
    updateBalance?: string | number | null;
    items?: ImportItemInput[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const accountId = Number(body.accountId);
  const items = Array.isArray(body.items) ? body.items : [];
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: "Cuenta inválida." }, { status: 400 });
  }
  if (items.length === 0 && (body.updateBalance === undefined || body.updateBalance === null || body.updateBalance === "")) {
    return NextResponse.json(
      { error: "Selecciona al menos un movimiento o indica el saldo al corte a actualizar." },
      { status: 400 }
    );
  }

  const affectBalance = body.affectBalance === true;
  const db = getDb();

  const account = db
    .prepare(
      "SELECT id, type, name, institution, cutoff_day, statement_ready_days FROM accounts WHERE id = ?"
    )
    .get(accountId) as
    | {
        id: number;
        type: string;
        name: string;
        institution: string;
        cutoff_day: number | null;
        statement_ready_days: number | null;
      }
    | undefined;
  if (!account) {
    return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
  }

  let importedCount = 0;

  try {
    db.transaction(() => {
      const insertStmt = db.prepare(
        `INSERT INTO transactions (
          type, amount_cents, account_id, to_account_id, category_id,
          description, merchant, date, installments_total, installments_current,
          balance_delta_cents, msi_active,
          is_reimbursable, reimbursement_status, reimbursed_by, reimbursed_to_account_id,
          notes, source
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'Importado de estado de cuenta', 'statement')`
      );

      for (const item of items) {
        const txType = item.type === "income" ? "income" : "expense";
        const amountCents = Math.round(Number(item.amountCents));
        if (!Number.isFinite(amountCents) || amountCents <= 0) continue;

        const date =
          item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : getTodayIso();
        const description = (item.description || "Movimiento importado").trim().slice(0, 120);
        const merchant = (item.merchant || "").trim().slice(0, 80);
        const categoryId = item.categoryId ? Number(item.categoryId) : null;
        const installmentsTotal =
          item.installmentsTotal && item.installmentsTotal >= 2 && item.installmentsTotal <= 48
            ? Math.floor(item.installmentsTotal)
            : 1;
        const installmentsCurrent =
          installmentsTotal > 1 && item.installmentsCurrent
            ? Math.min(installmentsTotal, Math.max(1, Math.floor(item.installmentsCurrent)))
            : 1;
        const msiActive = installmentsTotal > 1 ? 1 : 0;
        const balanceDeltaCents = affectBalance ? amountCents : 0;

        if (balanceDeltaCents > 0) {
          applyTransactionBalance(db, {
            type: txType,
            amountCents: balanceDeltaCents,
            accountId,
            toAccountId: null,
          });
        }

        const isReimb = item.isReimbursable ? 1 : 0;
        const reimbStatus = isReimb === 1 ? (txType === "income" ? "paid" : "pending") : "none";
        const reimbBy = isReimb === 1 ? (item.reimbursedBy || "").trim().slice(0, 60) : "";

        insertStmt.run(
          txType,
          amountCents,
          accountId,
          categoryId,
          description,
          merchant,
          date,
          installmentsTotal,
          installmentsCurrent,
          balanceDeltaCents,
          msiActive,
          isReimb,
          reimbStatus,
          reimbBy
        );
        importedCount++;
      }

      if (
        body.updateBalance !== undefined &&
        body.updateBalance !== null &&
        String(body.updateBalance).trim() !== ""
      ) {
        const num = Number(body.updateBalance);
        if (Number.isFinite(num)) {
          db.prepare("UPDATE accounts SET balance_cents = ? WHERE id = ?").run(
            Math.round(num * 100),
            accountId
          );
        }
      }

      if (account.type === "credit" && account.cutoff_day) {
        const reminder = getStatementReminderInfo(
          account.cutoff_day,
          account.institution,
          account.name,
          account.statement_ready_days
        );
        if (reminder) {
          db.prepare("UPDATE accounts SET statement_checked_cycle = ? WHERE id = ?").run(
            reminder.cycleKey,
            accountId
          );
        }
      }
    })();

    return NextResponse.json({ ok: true, importedCount });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error al importar movimientos" },
      { status: 400 }
    );
  }
}
