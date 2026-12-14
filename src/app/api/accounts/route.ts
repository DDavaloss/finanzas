import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { parseMoneyToCents } from "@/lib/format";

const VALID_TYPES = new Set(["debit", "credit", "cash", "savings", "investment", "crypto"]);
const VALID_ROLES = new Set(["general", "main", "bridge", "yield"]);

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const includeArchived = url.searchParams.get("archived") === "1";

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM accounts ${
        includeArchived ? "" : "WHERE is_archived = 0"
      } ORDER BY type ASC, id ASC`
    )
    .all();

  return NextResponse.json({ accounts: rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    name?: string;
    type?: string;
    institution?: string;
    last4?: string;
    currency?: string;
    balance?: string | number;
    creditLimit?: string | number;
    cutoffDay?: number | null;
    paymentDay?: number | null;
    annualRate?: string | number;
    exchangeRate?: string | number;
    annualFee?: string | number;
    annualFeeMonth?: number | null;
    minBalance?: string | number;
    accountRole?: string;
    color?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const name = (body.name || "").trim();
  const type = body.type || "debit";
  if (!name || !VALID_TYPES.has(type)) {
    return NextResponse.json(
      { error: "Nombre y tipo de cuenta válidos son requeridos." },
      { status: 400 }
    );
  }

  let balanceCents = 0;
  if (body.balance !== undefined && body.balance !== "" && Number(body.balance) !== 0) {
    const parsed = parseMoneyToCents(body.balance);
    if (parsed === null && Number(body.balance) < 0) {
      balanceCents = Math.round(Number(body.balance) * 100);
    } else if (parsed !== null) {
      balanceCents = parsed;
    }
  }

  let creditLimitCents = 0;
  if (type === "credit" && body.creditLimit !== undefined && body.creditLimit !== "") {
    const parsed = parseMoneyToCents(body.creditLimit);
    if (parsed !== null) creditLimitCents = parsed;
  }

  const institution = (body.institution || "").trim().slice(0, 60);
  const last4 = (body.last4 || "").replace(/\D/g, "").slice(0, 4);
  const currency = (body.currency || "MXN").trim().toUpperCase().slice(0, 6);
  const annualRate = Math.max(0, Math.min(200, Number(body.annualRate) || 0));
  const exchangeRate =
    currency === "MXN" ? 1 : Number(body.exchangeRate) > 0 ? Number(body.exchangeRate) : 1;
  const cutoffDay =
    body.cutoffDay && body.cutoffDay >= 1 && body.cutoffDay <= 31 ? body.cutoffDay : null;
  const paymentDay =
    body.paymentDay && body.paymentDay >= 1 && body.paymentDay <= 31 ? body.paymentDay : null;
  const annualFeeCents =
    type === "credit" && body.annualFee !== undefined && Number(body.annualFee) > 0
      ? Math.round(Number(body.annualFee) * 100)
      : 0;
  const annualFeeMonth =
    type === "credit" &&
    body.annualFeeMonth !== undefined &&
    body.annualFeeMonth !== null &&
    Number(body.annualFeeMonth) >= 0 &&
    Number(body.annualFeeMonth) <= 12
      ? Math.floor(Number(body.annualFeeMonth))
      : null;
  const minBalanceCents =
    type !== "credit" && body.minBalance !== undefined && Number(body.minBalance) > 0
      ? Math.round(Number(body.minBalance) * 100)
      : 0;
  const accountRole =
    body.accountRole && VALID_ROLES.has(body.accountRole) ? body.accountRole : "general";
  const color = /^#[0-9a-fA-F]{6}$/.test(body.color || "") ? body.color! : "#3b82f6";

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO accounts (
        name, type, institution, last4, currency, balance_cents, credit_limit_cents,
        cutoff_day, payment_day, annual_rate, exchange_rate,
        annual_fee_cents, annual_fee_month, min_balance_cents, account_role, color
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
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
      color
    );

  const created = db
    .prepare("SELECT * FROM accounts WHERE id = ?")
    .get(Number(result.lastInsertRowid));

  return NextResponse.json({ account: created }, { status: 201 });
}
