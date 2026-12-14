import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

const VALID_TYPES = new Set(["debit", "credit", "cash", "savings", "investment", "crypto"]);
const VALID_ROLES = new Set(["general", "main", "bridge", "yield"]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await context.params;
  const accountId = Number(id);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const db = getDb();
  const existing = db.prepare("SELECT * FROM accounts WHERE id = ?").get(accountId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
  }

  let body: {
    name?: string;
    type?: string;
    institution?: string;
    last4?: string;
    currency?: string;
    balance?: number;
    creditLimit?: number;
    cutoffDay?: number | null;
    paymentDay?: number | null;
    annualRate?: number;
    exchangeRate?: number;
    annualFee?: number;
    annualFeeMonth?: number | null;
    minBalance?: number;
    accountRole?: string;
    color?: string;
    isArchived?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const name = body.name !== undefined ? body.name.trim() : (existing.name as string);
  const type =
    body.type !== undefined && VALID_TYPES.has(body.type)
      ? body.type
      : (existing.type as string);
  const institution =
    body.institution !== undefined
      ? body.institution.trim().slice(0, 60)
      : (existing.institution as string);
  const last4 =
    body.last4 !== undefined
      ? body.last4.replace(/\D/g, "").slice(0, 4)
      : (existing.last4 as string);
  const currency =
    body.currency !== undefined
      ? body.currency.trim().toUpperCase().slice(0, 6) || "MXN"
      : (existing.currency as string);
  const balanceCents =
    body.balance !== undefined && Number.isFinite(Number(body.balance))
      ? Math.round(Number(body.balance) * 100)
      : (existing.balance_cents as number);
  const creditLimitCents =
    body.creditLimit !== undefined && Number.isFinite(Number(body.creditLimit))
      ? Math.round(Number(body.creditLimit) * 100)
      : (existing.credit_limit_cents as number);
  const cutoffDay =
    body.cutoffDay !== undefined ? body.cutoffDay : (existing.cutoff_day as number | null);
  const paymentDay =
    body.paymentDay !== undefined ? body.paymentDay : (existing.payment_day as number | null);
  const annualRate =
    body.annualRate !== undefined && Number.isFinite(Number(body.annualRate))
      ? Math.max(0, Math.min(200, Number(body.annualRate)))
      : (existing.annual_rate as number);
  const exchangeRate =
    currency === "MXN"
      ? 1
      : body.exchangeRate !== undefined && Number(body.exchangeRate) > 0
      ? Number(body.exchangeRate)
      : (existing.exchange_rate as number);
  const annualFeeCents =
    type !== "credit"
      ? 0
      : body.annualFee !== undefined && Number.isFinite(Number(body.annualFee))
      ? Math.max(0, Math.round(Number(body.annualFee) * 100))
      : (existing.annual_fee_cents as number);
  const annualFeeMonth =
    type !== "credit"
      ? null
      : body.annualFeeMonth !== undefined
      ? body.annualFeeMonth !== null &&
        Number(body.annualFeeMonth) >= 0 &&
        Number(body.annualFeeMonth) <= 12
        ? Math.floor(Number(body.annualFeeMonth))
        : null
      : (existing.annual_fee_month as number | null);
  const minBalanceCents =
    type === "credit"
      ? 0
      : body.minBalance !== undefined && Number.isFinite(Number(body.minBalance))
      ? Math.max(0, Math.round(Number(body.minBalance) * 100))
      : (existing.min_balance_cents as number);
  const accountRole =
    body.accountRole !== undefined && VALID_ROLES.has(body.accountRole)
      ? body.accountRole
      : (existing.account_role as string);
  const color =
    body.color && /^#[0-9a-fA-F]{6}$/.test(body.color)
      ? body.color
      : (existing.color as string);
  const isArchived =
    body.isArchived !== undefined
      ? body.isArchived
        ? 1
        : 0
      : (existing.is_archived as number);

  db.prepare(
    `UPDATE accounts
     SET name = ?, type = ?, institution = ?, last4 = ?, currency = ?, balance_cents = ?, credit_limit_cents = ?,
         cutoff_day = ?, payment_day = ?, annual_rate = ?, exchange_rate = ?,
         annual_fee_cents = ?, annual_fee_month = ?, min_balance_cents = ?, account_role = ?,
         color = ?, is_archived = ?
     WHERE id = ?`
  ).run(
    name,
    type,
    institution,
    last4,
    currency,
    balanceCents,
    creditLimitCents,
    cutoffDay,
    paymentDay,
    annualRate,
    exchangeRate,
    annualFeeCents,
    annualFeeMonth,
    minBalanceCents,
    accountRole,
    color,
    isArchived,
    accountId
  );

  const updated = db.prepare("SELECT * FROM accounts WHERE id = ?").get(accountId);
  return NextResponse.json({ account: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await context.params;
  const accountId = Number(id);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const db = getDb();
  const txCount = db
    .prepare("SELECT COUNT(*) as c FROM transactions WHERE account_id = ? OR to_account_id = ?")
    .get(accountId, accountId) as { c: number };

  if (txCount.c > 0) {
    db.prepare("UPDATE accounts SET is_archived = 1 WHERE id = ?").run(accountId);
    return NextResponse.json({ ok: true, archived: true });
  }

  db.prepare("DELETE FROM accounts WHERE id = ?").run(accountId);
  return NextResponse.json({ ok: true, deleted: true });
}
