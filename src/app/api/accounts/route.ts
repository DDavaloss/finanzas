import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { parseMoneyToCents } from "@/lib/format";
import { applyDailyYieldAccrual, getMexicoTodayIso } from "@/lib/yield-accrual";

const VALID_TYPES = new Set(["debit", "credit", "cash", "savings", "investment", "crypto"]);
const VALID_ROLES = new Set(["general", "main", "bridge", "yield"]);
const CLABE_REQUIRED_TYPES = new Set(["debit", "credit"]);
const VALID_IMAGE_DATA_URL = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const includeArchived = url.searchParams.get("archived") === "1";

  const db = getDb();
  applyDailyYieldAccrual(db);
  const rows = db
    .prepare(
      `SELECT * FROM accounts ${
        includeArchived ? "" : "WHERE is_archived = 0"
      } ORDER BY sort_order ASC, id ASC`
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
    statementReadyDays?: number | null;
    annualRate?: string | number;
    autoYield?: boolean;
    lastYieldDate?: string;
    exchangeRate?: string | number;
    acquiredDate?: string;
    purchaseExchangeRate?: string | number;
    annualFee?: string | number;
    annualFeeMonth?: number | null;
    minBalance?: string | number;
    accountRole?: string;
    clabe?: string;
    accountNumber?: string;
    clientNumber?: string;
    bankUsername?: string;
    branchOffice?: string;
    cardImage?: string;
    color?: string;
    includeInNetWorth?: boolean;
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

  const clabe = (body.clabe || "").replace(/\D/g, "").slice(0, 18);
  if (CLABE_REQUIRED_TYPES.has(type) && clabe.length !== 18) {
    return NextResponse.json(
      { error: "La CLABE interbancaria es obligatoria y debe tener 18 dígitos." },
      { status: 400 }
    );
  }
  if (clabe.length > 0 && clabe.length !== 18) {
    return NextResponse.json(
      { error: "La CLABE interbancaria debe tener exactamente 18 dígitos." },
      { status: 400 }
    );
  }

  const cardImage = (body.cardImage || "").trim();
  if (cardImage !== "") {
    if (cardImage.length > 240_000 || !VALID_IMAGE_DATA_URL.test(cardImage)) {
      return NextResponse.json(
        { error: "Imagen de tarjeta inválida o demasiado pesada (máx 180 KB)." },
        { status: 400 }
      );
    }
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
  const statementReadyDays =
    type === "credit" &&
    body.statementReadyDays !== undefined &&
    body.statementReadyDays !== null &&
    String(body.statementReadyDays).trim() !== "" &&
    Number.isFinite(Number(body.statementReadyDays))
      ? Math.min(15, Math.max(0, Math.floor(Number(body.statementReadyDays))))
      : null;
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
  const autoYield =
    type !== "credit" && annualRate > 0 && body.autoYield === true ? 1 : 0;
  const lastYieldDate =
    autoYield === 1
      ? body.lastYieldDate && /^\d{4}-\d{2}-\d{2}$/.test(body.lastYieldDate.trim())
        ? body.lastYieldDate.trim()
        : getMexicoTodayIso()
      : "";
  const accountRole =
    body.accountRole && VALID_ROLES.has(body.accountRole) ? body.accountRole : "general";
  const acquiredDate =
    currency === "MXN"
      ? ""
      : body.acquiredDate && /^\d{4}-\d{2}-\d{2}$/.test(body.acquiredDate.trim())
      ? body.acquiredDate.trim()
      : "";
  const purchaseExchangeRate =
    currency === "MXN"
      ? 0
      : body.purchaseExchangeRate !== undefined && Number(body.purchaseExchangeRate) > 0
      ? Number(body.purchaseExchangeRate)
      : 0;
  const fxUpdatedAt = currency === "MXN" ? "" : new Date().toISOString();
  const accountNumber = (body.accountNumber || "").trim().slice(0, 40);
  const clientNumber = (body.clientNumber || "").trim().slice(0, 40);
  const bankUsername = (body.bankUsername || "").trim().slice(0, 60);
  const branchOffice = (body.branchOffice || "").trim().slice(0, 60);
  const color = /^#[0-9a-fA-F]{6}$/.test(body.color || "") ? body.color! : "#3b82f6";
  const includeInNetWorth = body.includeInNetWorth === false ? 0 : 1;

  const db = getDb();
  const nextSort = (
    db.prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 as next FROM accounts").get() as {
      next: number;
    }
  ).next;

  const result = db
    .prepare(
      `INSERT INTO accounts (
        name, type, institution, last4, currency, balance_cents, credit_limit_cents,
        cutoff_day, payment_day, statement_ready_days, annual_rate, auto_yield, last_yield_date, exchange_rate,
        acquired_date, purchase_exchange_rate, fx_updated_at,
        annual_fee_cents, annual_fee_month, min_balance_cents, account_role,
        sort_order, clabe, account_number, client_number, bank_username, branch_office, card_image, color, include_in_net_worth
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
      statementReadyDays,
      annualRate,
      autoYield,
      lastYieldDate,
      exchangeRate,
      acquiredDate,
      purchaseExchangeRate,
      fxUpdatedAt,
      annualFeeCents,
      annualFeeMonth,
      minBalanceCents,
      accountRole,
      nextSort,
      clabe,
      accountNumber,
      clientNumber,
      bankUsername,
      branchOffice,
      cardImage,
      color,
      includeInNetWorth
    );

  const created = db
    .prepare("SELECT * FROM accounts WHERE id = ?")
    .get(Number(result.lastInsertRowid));

  return NextResponse.json({ account: created }, { status: 201 });
}
