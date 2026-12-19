import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { fetchMarketPriceInCurrency } from "@/lib/investments";

const REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const ticker = (url.searchParams.get("ticker") || "").trim().toUpperCase();
  const currency = (url.searchParams.get("currency") || "MXN").trim().toUpperCase();
  if (!ticker) {
    return NextResponse.json({ error: "Indica un ticker." }, { status: 400 });
  }

  const quote = await fetchMarketPriceInCurrency(ticker, currency);
  if (!quote) {
    return NextResponse.json(
      { error: "No se encontró cotización automática. Ingresa el precio manualmente." },
      { status: 404 }
    );
  }
  return NextResponse.json(quote);
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let force = false;
  try {
    const body = (await req.json()) as { force?: boolean };
    force = body?.force === true;
  } catch {
    // empty body ok
  }

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.id, p.ticker, p.currency, p.asset_type, p.price_updated_at
       FROM investment_positions p
       JOIN accounts a ON a.id = p.account_id
       WHERE a.is_archived = 0 AND p.asset_type != 'smart_cash'`
    )
    .all() as Array<{
    id: number;
    ticker: string;
    currency: string;
    asset_type: string;
    price_updated_at: string;
  }>;

  if (rows.length === 0) {
    return NextResponse.json({ updatedCount: 0, skipped: true });
  }

  const nowMs = Date.now();
  const staleRows = force
    ? rows
    : rows.filter((r) => {
        if (!r.price_updated_at) return true;
        const ts = Date.parse(r.price_updated_at);
        return !Number.isFinite(ts) || nowMs - ts >= REFRESH_INTERVAL_MS;
      });

  if (staleRows.length === 0) {
    return NextResponse.json({ updatedCount: 0, skipped: true });
  }

  const uniqueKeys = Array.from(
    new Set(staleRows.map((r) => `${r.ticker.toUpperCase()}|${r.currency.toUpperCase()}`))
  );
  const priceMap = new Map<string, number>();

  await Promise.all(
    uniqueKeys.map(async (key) => {
      const [ticker, currency] = key.split("|");
      const quote = await fetchMarketPriceInCurrency(ticker, currency);
      if (quote && quote.price > 0) {
        priceMap.set(key, Math.round(quote.price * 100));
      }
    })
  );

  const nowIso = new Date().toISOString();
  const updateStmt = db.prepare(
    "UPDATE investment_positions SET current_price_cents = ?, price_updated_at = ? WHERE id = ?"
  );

  let updatedCount = 0;
  db.transaction(() => {
    for (const r of staleRows) {
      const key = `${r.ticker.toUpperCase()}|${r.currency.toUpperCase()}`;
      const priceCents = priceMap.get(key);
      if (priceCents !== undefined) {
        updateStmt.run(priceCents, nowIso, r.id);
        updatedCount++;
      }
    }
  })();

  return NextResponse.json({ updatedCount, refreshedAt: nowIso });
}
