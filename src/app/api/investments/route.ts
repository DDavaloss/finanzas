import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getCurrentMonthPrefix, getTodayIso } from "@/lib/format";
import { fetchRateToMxn } from "@/lib/fx";
import { InvestmentDividend, InvestmentPosition, InvestmentSummary } from "@/types/finance";

const VALID_ASSET_TYPES = new Set(["stock", "etf", "fibra", "smart_cash", "bond", "other"]);

function resolveOrCreatePhysicalAccountId(db: ReturnType<typeof getDb>): number {
  const existingPhysical = db
    .prepare(
      "SELECT id FROM accounts WHERE is_archived = 0 AND (LOWER(name) LIKE '%metales f%sicos%' OR LOWER(institution) LIKE '%f%sico%') LIMIT 1"
    )
    .get() as { id: number } | undefined;

  if (existingPhysical) {
    return existingPhysical.id;
  }

  const nextSort = (
    db.prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 as next FROM accounts").get() as {
      next: number;
    }
  ).next;
  const inserted = db
    .prepare(
      `INSERT INTO accounts (
        name, type, institution, currency, balance_cents, color, sort_order
      ) VALUES ('Metales físicos', 'cash', 'Físico (En casa)', 'MXN', 0, '#d97706', ?)`
    )
    .run(nextSort);
  return Number(inserted.lastInsertRowid);
}

async function getRateToMxn(db: ReturnType<typeof getDb>, rawCurrency: string): Promise<number> {
  const cur = (rawCurrency || "MXN").toUpperCase();
  if (cur === "MXN") return 1;
  const fromAcc = db
    .prepare(
      "SELECT exchange_rate FROM accounts WHERE UPPER(currency) = ? AND exchange_rate > 0 AND is_archived = 0 LIMIT 1"
    )
    .get(cur) as { exchange_rate: number } | undefined;
  if (fromAcc && fromAcc.exchange_rate > 0) return fromAcc.exchange_rate;
  const live = await fetchRateToMxn(cur);
  return live && live.rateToMxn > 0 ? live.rateToMxn : cur === "USD" ? 20 : 1;
}

async function syncInvestmentAccountBalance(db: ReturnType<typeof getDb>, accountId: number) {
  const acc = db
    .prepare("SELECT id, currency, exchange_rate FROM accounts WHERE id = ?")
    .get(accountId) as { id: number; currency: string; exchange_rate: number } | undefined;
  if (!acc) return;

  const positions = db
    .prepare(
      "SELECT shares, current_price_cents, currency FROM investment_positions WHERE account_id = ?"
    )
    .all(accountId) as Array<{ shares: number; current_price_cents: number; currency: string }>;

  if (positions.length === 0) return;

  const accCur = (acc.currency || "MXN").toUpperCase();
  const accRateToMxn = await getRateToMxn(db, accCur);

  let totalCents = 0;
  for (const p of positions) {
    const posCur = (p.currency || "MXN").toUpperCase();
    const valueCents = p.shares * p.current_price_cents;
    if (posCur === accCur) {
      totalCents += Math.round(valueCents);
    } else {
      // Convert position currency -> MXN -> account currency (e.g. gold in USD into an MXN account)
      const posRateToMxn = await getRateToMxn(db, posCur);
      totalCents += Math.round((valueCents * posRateToMxn) / (accRateToMxn || 1));
    }
  }

  db.prepare("UPDATE accounts SET balance_cents = ? WHERE id = ?").run(totalCents, accountId);
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const db = getDb();
  const positions = db
    .prepare(
      `SELECT p.*, a.name as account_name, a.institution as account_institution,
              a.currency as account_currency, a.exchange_rate as account_exchange_rate
       FROM investment_positions p
       JOIN accounts a ON a.id = p.account_id
       WHERE a.is_archived = 0
       ORDER BY (p.shares * p.current_price_cents) DESC, p.id DESC`
    )
    .all() as InvestmentPosition[];

  const dividends = db
    .prepare(
      `SELECT d.*, a.name as account_name
       FROM investment_dividends d
       JOIN accounts a ON a.id = d.account_id
       ORDER BY d.pay_date DESC, d.id DESC
       LIMIT 100`
    )
    .all() as InvestmentDividend[];

  const currentMonth = getCurrentMonthPrefix();
  const currentYear = getTodayIso().slice(0, 4);

  // Build quick fx lookup from accounts for USD/other currencies
  const fxLookup = new Map<string, number>([["MXN", 1]]);
  const accFx = db
    .prepare("SELECT currency, exchange_rate FROM accounts WHERE is_archived = 0 AND exchange_rate > 0")
    .all() as Array<{ currency: string; exchange_rate: number }>;
  for (const row of accFx) {
    if (!fxLookup.has(row.currency.toUpperCase())) {
      fxLookup.set(row.currency.toUpperCase(), row.exchange_rate);
    }
  }
  let usdToMxnRate = fxLookup.get("USD") || 0;
  if (!usdToMxnRate || usdToMxnRate <= 0) {
    const liveUsd = await fetchRateToMxn("USD");
    usdToMxnRate = liveUsd && liveUsd.rateToMxn > 0 ? liveUsd.rateToMxn : 20;
    fxLookup.set("USD", usdToMxnRate);
  }
  const toMxnRate = (cur: string, fallbackAccRate?: number) => {
    const c = (cur || "MXN").toUpperCase();
    if (c === "MXN") return 1;
    if (fxLookup.has(c)) return fxLookup.get(c)!;
    return fallbackAccRate && fallbackAccRate > 0 ? fallbackAccRate : 1;
  };

  let totalCurrentMxnCents = 0;
  let totalCostMxnCents = 0;
  let estimatedAnnualDividendsMxnCents = 0;

  for (const pos of positions) {
    const fx = toMxnRate(pos.currency, pos.account_exchange_rate);
    const curValMxn = Math.round(pos.shares * pos.current_price_cents * fx);
    const costValMxn =
      pos.avg_cost_cents > 0 ? Math.round(pos.shares * pos.avg_cost_cents * fx) : curValMxn;
    totalCurrentMxnCents += curValMxn;
    totalCostMxnCents += costValMxn;
    if (pos.annual_dividend_yield > 0) {
      estimatedAnnualDividendsMxnCents += Math.round(
        curValMxn * (pos.annual_dividend_yield / 100)
      );
    }
  }

  let monthDividendsMxnCents = 0;
  let yearDividendsMxnCents = 0;
  let allTimeDividendsMxnCents = 0;

  for (const div of dividends) {
    const fx = toMxnRate(div.currency);
    const netMxn = Math.round(div.net_amount_cents * fx);
    allTimeDividendsMxnCents += netMxn;
    if (div.pay_date.startsWith(currentYear)) {
      yearDividendsMxnCents += netMxn;
    }
    if (div.pay_date.startsWith(currentMonth)) {
      monthDividendsMxnCents += netMxn;
    }
  }

  const totalPnlMxnCents = totalCurrentMxnCents - totalCostMxnCents;
  const totalPnlPct = totalCostMxnCents > 0 ? (totalPnlMxnCents / totalCostMxnCents) * 100 : 0;

  const summary: InvestmentSummary = {
    totalCurrentMxnCents,
    totalCostMxnCents,
    totalPnlMxnCents,
    totalPnlPct,
    monthDividendsMxnCents,
    yearDividendsMxnCents,
    allTimeDividendsMxnCents,
    estimatedAnnualDividendsMxnCents,
  };

  return NextResponse.json({ positions, dividends, summary, usdToMxnRate });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    accountId?: number;
    ticker?: string;
    name?: string;
    assetType?: string;
    currency?: string;
    shares?: number | string;
    avgCost?: number | string;
    currentPrice?: number | string;
    annualDividendYield?: number | string;
    acquiredDate?: string;
    syncAccountBalance?: boolean;
    usePhysicalAccount?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  let accountId = Number(body.accountId);
  const usePhysicalAccount = body.usePhysicalAccount === true;
  const ticker = (body.ticker || "").trim().toUpperCase().slice(0, 20);
  const name = (body.name || "").trim().slice(0, 80);
  const assetType =
    body.assetType && VALID_ASSET_TYPES.has(body.assetType) ? body.assetType : "etf";
  const currency = (body.currency || "MXN").trim().toUpperCase().slice(0, 6);
  const shares = Number(body.shares);
  const avgCost = Number(body.avgCost);
  const currentPrice =
    body.currentPrice !== undefined && String(body.currentPrice).trim() !== ""
      ? Number(body.currentPrice)
      : avgCost;
  const annualDividendYield = Math.max(0, Math.min(200, Number(body.annualDividendYield) || 0));
  const acquiredDate =
    body.acquiredDate && /^\d{4}-\d{2}-\d{2}$/.test(body.acquiredDate.trim())
      ? body.acquiredDate.trim()
      : "";

  if (!usePhysicalAccount && (!Number.isInteger(accountId) || accountId <= 0)) {
    return NextResponse.json({ error: "Selecciona una cuenta de inversión válida." }, { status: 400 });
  }
  if (!ticker) {
    return NextResponse.json({ error: "Ingresa el ticker o emisora (ej. VOO, FMTY14)." }, { status: 400 });
  }
  if (!Number.isFinite(shares) || shares <= 0) {
    return NextResponse.json({ error: "La cantidad de títulos debe ser mayor a 0." }, { status: 400 });
  }
  if (!Number.isFinite(avgCost) || avgCost < 0) {
    return NextResponse.json({ error: "El precio promedio de compra no es válido." }, { status: 400 });
  }
  if (!Number.isFinite(currentPrice) || currentPrice < 0) {
    return NextResponse.json({ error: "El precio actual no es válido." }, { status: 400 });
  }

  const db = getDb();
  if (usePhysicalAccount) {
    accountId = resolveOrCreatePhysicalAccountId(db);
  } else {
    const acc = db.prepare("SELECT id FROM accounts WHERE id = ?").get(accountId);
    if (!acc) {
      return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
    }
  }

  const nowIso = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO investment_positions (
        account_id, ticker, name, asset_type, currency, shares,
        avg_cost_cents, current_price_cents, annual_dividend_yield, acquired_date, price_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      accountId,
      ticker,
      name || ticker,
      assetType,
      currency,
      shares,
      Math.round(avgCost * 100),
      Math.round(currentPrice * 100),
      annualDividendYield,
      acquiredDate,
      nowIso
    );

  if (body.syncAccountBalance) {
    await syncInvestmentAccountBalance(db, accountId);
  }

  const created = db
    .prepare("SELECT * FROM investment_positions WHERE id = ?")
    .get(Number(result.lastInsertRowid));
  return NextResponse.json({ position: created }, { status: 201 });
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: {
    id?: number;
    accountId?: number;
    ticker?: string;
    name?: string;
    assetType?: string;
    currency?: string;
    shares?: number | string;
    avgCost?: number | string;
    currentPrice?: number | string;
    annualDividendYield?: number | string;
    acquiredDate?: string;
    syncAccountBalance?: boolean;
    usePhysicalAccount?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID de posición inválido." }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM investment_positions WHERE id = ?")
    .get(id) as InvestmentPosition | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Posición no encontrada." }, { status: 404 });
  }

  const ticker =
    body.ticker !== undefined
      ? body.ticker.trim().toUpperCase().slice(0, 20) || existing.ticker
      : existing.ticker;
  const name =
    body.name !== undefined ? body.name.trim().slice(0, 80) : existing.name;
  const assetType =
    body.assetType && VALID_ASSET_TYPES.has(body.assetType)
      ? body.assetType
      : existing.asset_type;
  const currency =
    body.currency !== undefined
      ? body.currency.trim().toUpperCase().slice(0, 6) || existing.currency
      : existing.currency;
  const shares =
    body.shares !== undefined && Number(body.shares) > 0
      ? Number(body.shares)
      : existing.shares;
  const avgCostCents =
    body.avgCost !== undefined && Number.isFinite(Number(body.avgCost))
      ? Math.max(0, Math.round(Number(body.avgCost) * 100))
      : existing.avg_cost_cents;
  const currentPriceCents =
    body.currentPrice !== undefined && Number.isFinite(Number(body.currentPrice))
      ? Math.max(0, Math.round(Number(body.currentPrice) * 100))
      : existing.current_price_cents;
  const annualDividendYield =
    body.annualDividendYield !== undefined && Number.isFinite(Number(body.annualDividendYield))
      ? Math.max(0, Math.min(200, Number(body.annualDividendYield)))
      : existing.annual_dividend_yield;
  const acquiredDate =
    body.acquiredDate !== undefined
      ? /^\d{4}-\d{2}-\d{2}$/.test(body.acquiredDate.trim())
        ? body.acquiredDate.trim()
        : ""
      : existing.acquired_date;

  let targetAccountId = existing.account_id;
  if (body.usePhysicalAccount === true) {
    targetAccountId = resolveOrCreatePhysicalAccountId(db);
  } else if (body.accountId !== undefined && Number.isInteger(Number(body.accountId)) && Number(body.accountId) > 0) {
    const acc = db.prepare("SELECT id FROM accounts WHERE id = ?").get(Number(body.accountId));
    if (!acc) {
      return NextResponse.json({ error: "Cuenta no encontrada." }, { status: 404 });
    }
    targetAccountId = Number(body.accountId);
  }

  db.prepare(
    `UPDATE investment_positions
     SET account_id = ?, ticker = ?, name = ?, asset_type = ?, currency = ?, shares = ?,
         avg_cost_cents = ?, current_price_cents = ?, annual_dividend_yield = ?,
         acquired_date = ?, price_updated_at = ?
     WHERE id = ?`
  ).run(
    targetAccountId,
    ticker,
    name,
    assetType,
    currency,
    shares,
    avgCostCents,
    currentPriceCents,
    annualDividendYield,
    acquiredDate,
    new Date().toISOString(),
    id
  );

  if (body.syncAccountBalance) {
    await syncInvestmentAccountBalance(db, targetAccountId);
  }

  const updated = db.prepare("SELECT * FROM investment_positions WHERE id = ?").get(id);
  return NextResponse.json({ position: updated });
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const db = getDb();
  const res = db.prepare("DELETE FROM investment_positions WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Posición no encontrada" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
