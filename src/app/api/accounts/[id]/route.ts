import { NextResponse } from "next/server";
import { getSessionUser, verifyPassword, verifyTotpCode } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getMexicoTodayIso } from "@/lib/yield-accrual";

const VALID_TYPES = new Set(["debit", "credit", "cash", "savings", "investment", "crypto"]);
const VALID_ROLES = new Set(["general", "main", "bridge", "yield"]);
const CLABE_REQUIRED_TYPES = new Set(["debit", "credit"]);
const VALID_IMAGE_DATA_URL = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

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
    statementReadyDays?: number | null;
    statementCheckedCycle?: string;
    annualRate?: number;
    autoYield?: boolean;
    lastYieldDate?: string;
    exchangeRate?: number;
    acquiredDate?: string;
    purchaseExchangeRate?: number;
    annualFee?: number;
    annualFeeMonth?: number | null;
    minBalance?: number;
    accountRole?: string;
    clabe?: string;
    accountNumber?: string;
    clientNumber?: string;
    bankUsername?: string;
    branchOffice?: string;
    cardImage?: string;
    securityCode?: string;
    securityPassword?: string;
    color?: string;
    isArchived?: boolean;
    includeInNetWorth?: boolean;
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

  const existingClabe = String(existing.clabe || "");
  const nextClabe =
    body.clabe !== undefined
      ? body.clabe.replace(/\D/g, "").slice(0, 18)
      : existingClabe;

  if (CLABE_REQUIRED_TYPES.has(type) && nextClabe.length !== 18) {
    return NextResponse.json(
      { error: "La CLABE interbancaria es obligatoria y debe tener 18 dígitos." },
      { status: 400 }
    );
  }
  if (nextClabe.length > 0 && nextClabe.length !== 18) {
    return NextResponse.json(
      { error: "La CLABE interbancaria debe tener exactamente 18 dígitos." },
      { status: 400 }
    );
  }

  const clabeChanged = existingClabe !== "" && nextClabe !== existingClabe;
  if (clabeChanged) {
    const userRow = db
      .prepare("SELECT password_hash, totp_secret, totp_enabled FROM users WHERE id = ?")
      .get(user.id) as
      | { password_hash: string; totp_secret: string | null; totp_enabled: number }
      | undefined;

    if (!userRow) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 401 });
    }

    if (userRow.totp_enabled === 1 && userRow.totp_secret) {
      if (!verifyTotpCode(userRow.totp_secret, body.securityCode || "")) {
        return NextResponse.json(
          {
            error:
              "Código 2FA inválido o faltante. Se requiere verificación de 2 pasos para cambiar la CLABE.",
          },
          { status: 403 }
        );
      }
    } else if (!verifyPassword(body.securityPassword || "", userRow.password_hash)) {
      return NextResponse.json(
        {
          error:
            "Contraseña incorrecta. Se requiere verificación de seguridad para cambiar la CLABE.",
        },
        { status: 403 }
      );
    }
  }

  let cardImage = String(existing.card_image || "");
  if (body.cardImage !== undefined) {
    const trimmedImg = body.cardImage.trim();
    if (trimmedImg !== "") {
      if (trimmedImg.length > 240_000 || !VALID_IMAGE_DATA_URL.test(trimmedImg)) {
        return NextResponse.json(
          { error: "Imagen de tarjeta inválida o demasiado pesada (máx 180 KB)." },
          { status: 400 }
        );
      }
    }
    cardImage = trimmedImg;
  }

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
  const statementReadyDays =
    type !== "credit"
      ? null
      : body.statementReadyDays !== undefined
      ? body.statementReadyDays !== null &&
        String(body.statementReadyDays).trim() !== "" &&
        Number.isFinite(Number(body.statementReadyDays))
        ? Math.min(15, Math.max(0, Math.floor(Number(body.statementReadyDays))))
        : null
      : (existing.statement_ready_days as number | null);
  const statementCheckedCycle =
    body.statementCheckedCycle !== undefined
      ? String(body.statementCheckedCycle).trim().slice(0, 16)
      : String(existing.statement_checked_cycle || "");
  const annualRate =
    body.annualRate !== undefined && Number.isFinite(Number(body.annualRate))
      ? Math.max(0, Math.min(200, Number(body.annualRate)))
      : (existing.annual_rate as number);
  const autoYield =
    type === "credit" || annualRate <= 0
      ? 0
      : body.autoYield !== undefined
      ? body.autoYield
        ? 1
        : 0
      : Number(existing.auto_yield || 0);
  const existingLastYieldDate = String(existing.last_yield_date || "");
  const requestedLastYieldDate =
    body.lastYieldDate !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(body.lastYieldDate.trim())
      ? body.lastYieldDate.trim()
      : null;
  const lastYieldDate =
    autoYield === 1
      ? requestedLastYieldDate || existingLastYieldDate || getMexicoTodayIso()
      : requestedLastYieldDate || existingLastYieldDate;
  const exchangeRate =
    currency === "MXN"
      ? 1
      : body.exchangeRate !== undefined && Number(body.exchangeRate) > 0
      ? Number(body.exchangeRate)
      : (existing.exchange_rate as number);
  const acquiredDate =
    currency === "MXN"
      ? ""
      : body.acquiredDate !== undefined
      ? /^\d{4}-\d{2}-\d{2}$/.test(body.acquiredDate.trim())
        ? body.acquiredDate.trim()
        : ""
      : String(existing.acquired_date || "");
  const purchaseExchangeRate =
    currency === "MXN"
      ? 0
      : body.purchaseExchangeRate !== undefined
      ? Number(body.purchaseExchangeRate) > 0
        ? Number(body.purchaseExchangeRate)
        : 0
      : Number(existing.purchase_exchange_rate || 0);
  const fxUpdatedAt =
    currency === "MXN"
      ? ""
      : body.exchangeRate !== undefined && Number(body.exchangeRate) !== Number(existing.exchange_rate)
      ? new Date().toISOString()
      : String(existing.fx_updated_at || "");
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
  const accountNumber =
    body.accountNumber !== undefined
      ? body.accountNumber.trim().slice(0, 40)
      : String(existing.account_number || "");
  const clientNumber =
    body.clientNumber !== undefined
      ? body.clientNumber.trim().slice(0, 40)
      : String(existing.client_number || "");
  const bankUsername =
    body.bankUsername !== undefined
      ? body.bankUsername.trim().slice(0, 60)
      : String(existing.bank_username || "");
  const branchOffice =
    body.branchOffice !== undefined
      ? body.branchOffice.trim().slice(0, 60)
      : String(existing.branch_office || "");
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
  const includeInNetWorth =
    body.includeInNetWorth !== undefined
      ? body.includeInNetWorth
        ? 1
        : 0
      : existing.include_in_net_worth !== undefined && existing.include_in_net_worth !== null
      ? Number(existing.include_in_net_worth)
      : 1;

  db.transaction(() => {
    db.prepare(
      `UPDATE accounts
       SET name = ?, type = ?, institution = ?, last4 = ?, currency = ?, balance_cents = ?, credit_limit_cents = ?,
           cutoff_day = ?, payment_day = ?, statement_ready_days = ?, statement_checked_cycle = ?,
           annual_rate = ?, auto_yield = ?, last_yield_date = ?, exchange_rate = ?, acquired_date = ?, purchase_exchange_rate = ?, fx_updated_at = ?,
           annual_fee_cents = ?, annual_fee_month = ?, min_balance_cents = ?, account_role = ?,
           clabe = ?, account_number = ?, client_number = ?, bank_username = ?, branch_office = ?, card_image = ?,
           color = ?, is_archived = ?, include_in_net_worth = ?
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
      statementReadyDays,
      statementCheckedCycle,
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
      nextClabe,
      accountNumber,
      clientNumber,
      bankUsername,
      branchOffice,
      cardImage,
      color,
      isArchived,
      includeInNetWorth,
      accountId
    );

    if (clabeChanged) {
      db.prepare(
        "INSERT INTO security_logs (user_id, action, details) VALUES (?, 'CLABE_CHANGE', ?)"
      ).run(
        user.id,
        `Cuenta #${accountId} (${name}): CLABE terminación ••${existingClabe.slice(-4)} → ${
          nextClabe ? `••${nextClabe.slice(-4)}` : "(sin CLABE)"
        }`
      );
    }
  })();

  const updated = db.prepare("SELECT * FROM accounts WHERE id = ?").get(accountId);
  return NextResponse.json({ account: updated });
}

export async function DELETE(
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

  const url = new URL(req.url);
  const force = url.searchParams.get("force") === "1";

  const db = getDb();
  const account = db
    .prepare("SELECT id, balance_cents, is_archived FROM accounts WHERE id = ?")
    .get(accountId) as { id: number; balance_cents: number; is_archived: number } | undefined;
  if (!account) {
    return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
  }

  const txCount = db
    .prepare("SELECT COUNT(*) as c FROM transactions WHERE account_id = ? OR to_account_id = ?")
    .get(accountId, accountId) as { c: number };
  const invPosCount = db
    .prepare("SELECT COUNT(*) as c FROM investment_positions WHERE account_id = ?")
    .get(accountId) as { c: number };
  const invDivCount = db
    .prepare("SELECT COUNT(*) as c FROM investment_dividends WHERE account_id = ?")
    .get(accountId) as { c: number };

  const hasData =
    txCount.c > 0 ||
    account.balance_cents !== 0 ||
    invPosCount.c > 0 ||
    invDivCount.c > 0;

  if (force) {
    if (txCount.c > 0) {
      return NextResponse.json(
        { error: "No se puede eliminar definitivamente una cuenta con movimientos." },
        { status: 400 }
      );
    }
    db.prepare("DELETE FROM accounts WHERE id = ?").run(accountId);
    return NextResponse.json({ ok: true, deleted: true });
  }

  if (hasData) {
    db.prepare("UPDATE accounts SET is_archived = 1 WHERE id = ?").run(accountId);
    return NextResponse.json({ ok: true, archived: true });
  }

  db.prepare("DELETE FROM accounts WHERE id = ?").run(accountId);
  return NextResponse.json({ ok: true, deleted: true });
}
