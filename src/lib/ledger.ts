import Database from "better-sqlite3";

export type TxType = "expense" | "income" | "transfer" | "card_payment";

interface AccountRow {
  id: number;
  type: "debit" | "credit" | "cash" | "savings" | "investment" | "crypto";
  balance_cents: number;
  currency: string;
  exchange_rate: number;
}

/**
 * Applies or reverts the balance impact of a transaction.
 * For credit cards, balance_cents represents current debt (positive = owed).
 * For all other accounts, balance_cents represents available funds.
 */
export function applyTransactionBalance(
  db: Database.Database,
  params: {
    type: TxType;
    amountCents: number;
    accountId: number;
    toAccountId: number | null;
    revert?: boolean;
  }
) {
  const sign = params.revert ? -1 : 1;
  const fromAcc = db
    .prepare("SELECT id, type, balance_cents, currency, exchange_rate FROM accounts WHERE id = ?")
    .get(params.accountId) as AccountRow | undefined;

  if (!fromAcc) {
    throw new Error("Cuenta de origen no encontrada.");
  }

  if (params.amountCents === 0) {
    return;
  }

  const updateStmt = db.prepare(
    "UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ?"
  );

  if (params.type === "expense") {
    // Credit card expense increases debt; debit/cash/savings expense decreases balance
    const delta = fromAcc.type === "credit" ? params.amountCents : -params.amountCents;
    updateStmt.run(delta * sign, fromAcc.id);
    return;
  }

  if (params.type === "income") {
    // Income/refund on credit card decreases debt; on debit/cash/savings increases balance
    const delta = fromAcc.type === "credit" ? -params.amountCents : params.amountCents;
    updateStmt.run(delta * sign, fromAcc.id);
    return;
  }

  if (params.type === "transfer" || params.type === "card_payment") {
    if (params.type === "card_payment" && !params.toAccountId) {
      throw new Error("Tarjeta de destino requerida para pago de tarjeta.");
    }

    // Source account decreases (or if credit cash advance, increases debt)
    const fromDelta = fromAcc.type === "credit" ? params.amountCents : -params.amountCents;
    updateStmt.run(fromDelta * sign, fromAcc.id);

    if (!params.toAccountId) {
      // External transfer: only source account balance is updated
      return;
    }

    const toAcc = db
      .prepare("SELECT id, type, balance_cents, currency, exchange_rate FROM accounts WHERE id = ?")
      .get(params.toAccountId) as AccountRow | undefined;

    if (!toAcc) {
      throw new Error("Cuenta de destino no encontrada.");
    }

    // Convert cross-currency transfers via MXN exchange rate
    let destAmountCents = params.amountCents;
    if (fromAcc.currency !== toAcc.currency) {
      const amountMxn = params.amountCents * (fromAcc.exchange_rate || 1);
      destAmountCents = Math.round(amountMxn / (toAcc.exchange_rate || 1));
    }

    // Destination: if credit card, payment decreases debt; otherwise increases balance
    const toDelta = toAcc.type === "credit" ? -destAmountCents : destAmountCents;
    updateStmt.run(toDelta * sign, toAcc.id);
  }
}
