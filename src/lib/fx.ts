import { getTodayIso } from "./format";

export const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  USDT: "tether",
  USDC: "usd-coin",
  SOL: "solana",
  XRP: "ripple",
  BNB: "binancecoin",
  ADA: "cardano",
  DOGE: "dogecoin",
  LTC: "litecoin",
  MATIC: "matic-network",
  AVAX: "avalanche-2",
  DOT: "polkadot",
};

export interface FxRateResult {
  currency: string;
  rateToMxn: number;
  date: string;
  isHistorical: boolean;
  source: string;
}

export async function fetchRateToMxn(
  rawCurrency: string,
  requestedDate?: string
): Promise<FxRateResult | null> {
  const currency = rawCurrency.trim().toUpperCase();
  const today = getTodayIso();
  const date =
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : today;
  const isHistorical = date < today;

  if (currency === "MXN") {
    return { currency: "MXN", rateToMxn: 1, date, isHistorical: false, source: "base" };
  }

  const cgId = COINGECKO_IDS[currency];
  if (cgId) {
    // Crypto via CoinGecko
    if (isHistorical) {
      const [y, m, d] = date.split("-");
      const cgDate = `${d}-${m}-${y}`;
      try {
        const res = await fetch(
          `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(cgId)}/history?date=${cgDate}&localization=false`,
          { signal: AbortSignal.timeout(4500), cache: "no-store" }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            market_data?: { current_price?: { mxn?: number } };
          };
          const price = data?.market_data?.current_price?.mxn;
          if (typeof price === "number" && Number.isFinite(price) && price > 0) {
            return {
              currency,
              rateToMxn: Number(price.toFixed(4)),
              date,
              isHistorical: true,
              source: "coingecko-history",
            };
          }
        }
      } catch {
        // Fallback to spot below
      }
    }

    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(cgId)}&vs_currencies=mxn`,
        { signal: AbortSignal.timeout(4500), cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as Record<string, { mxn?: number }>;
        const price = data?.[cgId]?.mxn;
        if (typeof price === "number" && Number.isFinite(price) && price > 0) {
          return {
            currency,
            rateToMxn: Number(price.toFixed(4)),
            date: today,
            isHistorical: false,
            source: "coingecko",
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Fiat currencies: historical via Frankfurter (ECB data), current via open.er-api
  if (isHistorical) {
    try {
      const res = await fetch(
        `https://api.frankfurter.app/${date}?from=${encodeURIComponent(currency)}&to=MXN`,
        { signal: AbortSignal.timeout(4000), cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { rates?: { MXN?: number } };
        const rate = data?.rates?.MXN;
        if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
          return {
            currency,
            rateToMxn: Number(rate.toFixed(4)),
            date,
            isHistorical: true,
            source: "frankfurter",
          };
        }
      }
    } catch {
      // Fallback to spot below
    }
  }

  try {
    const res = await fetch(
      `https://open.er-api.com/v6/latest/${encodeURIComponent(currency)}`,
      { signal: AbortSignal.timeout(4000), cache: "no-store" }
    );
    if (res.ok) {
      const data = (await res.json()) as { rates?: Record<string, number> };
      const rate = data?.rates?.MXN;
      if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
        return {
          currency,
          rateToMxn: Number(rate.toFixed(4)),
          date: today,
          isHistorical: false,
          source: "er-api",
        };
      }
    }
  } catch {
    // Unavailable
  }

  return null;
}

export type FxSignal = "sell" | "hold" | "buy_dip" | "no_basis";

export interface FxPerformance {
  currentMxnCents: number;
  costMxnCents: number;
  pnlMxnCents: number;
  pnlPct: number;
  diffPerUnit: number;
  daysHeld: number | null;
  signal: FxSignal;
  signalLabel: string;
  signalReason: string;
}

export function computeFxPerformance(acc: {
  balance_cents: number;
  currency: string;
  exchange_rate: number;
  purchase_exchange_rate: number;
  acquired_date: string;
}): FxPerformance {
  const currentRate = acc.exchange_rate || 1;
  const currentMxnCents = Math.round(acc.balance_cents * currentRate);
  const baseRate = acc.purchase_exchange_rate || 0;

  let daysHeld: number | null = null;
  if (acc.acquired_date && /^\d{4}-\d{2}-\d{2}$/.test(acc.acquired_date)) {
    const start = new Date(`${acc.acquired_date}T12:00:00Z`).getTime();
    const now = new Date(`${getTodayIso()}T12:00:00Z`).getTime();
    if (Number.isFinite(start) && Number.isFinite(now)) {
      daysHeld = Math.max(0, Math.round((now - start) / (1000 * 60 * 60 * 24)));
    }
  }

  if (baseRate <= 0) {
    return {
      currentMxnCents,
      costMxnCents: currentMxnCents,
      pnlMxnCents: 0,
      pnlPct: 0,
      diffPerUnit: 0,
      daysHeld,
      signal: "no_basis",
      signalLabel: "Sin precio de compra",
      signalReason: "Edita la cuenta para guardar la fecha y TC de compra",
    };
  }

  const costMxnCents = Math.round(acc.balance_cents * baseRate);
  const pnlMxnCents = currentMxnCents - costMxnCents;
  const pnlPct = ((currentRate - baseRate) / baseRate) * 100;
  const diffPerUnit = currentRate - baseRate;

  let signal: FxSignal = "hold";
  let signalLabel = "Estable · Esperar";
  let signalReason = `Casi sin cambio frente a tu compra (${baseRate.toFixed(2)} MXN)`;

  if (pnlPct >= 2.0) {
    signal = "sell";
    signalLabel = "Subió · Puedes vender";
    signalReason = `Ganando +${pnlPct.toFixed(2)}% frente al peso mexicano`;
  } else if (pnlPct <= -1.5) {
    signal = "buy_dip";
    signalLabel = "Perdió valor · Esperar o comprar";
    signalReason = `${acc.currency} bajó ${Math.abs(pnlPct).toFixed(2)}% vs MXN; si no urge cambiar, conviene esperar o promediar`;
  }

  return {
    currentMxnCents,
    costMxnCents,
    pnlMxnCents,
    pnlPct,
    diffPerUnit,
    daysHeld,
    signal,
    signalLabel,
    signalReason,
  };
}
