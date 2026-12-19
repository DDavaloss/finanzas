import { fetchRateToMxn } from "./fx";

export const TROY_OUNCE_GRAMS = 31.1034768;

export const METAL_TICKERS: Record<
  string,
  { yahooSymbol: string; perGram: boolean; defaultName: string; unitLabel: string }
> = {
  "XAU-G": {
    yahooSymbol: "GC=F",
    perGram: true,
    defaultName: "Oro 24k (por gramo)",
    unitLabel: "g",
  },
  "XAU-OZ": {
    yahooSymbol: "GC=F",
    perGram: false,
    defaultName: "Oro 24k (onza troy)",
    unitLabel: "oz",
  },
  "XAG-G": {
    yahooSymbol: "SI=F",
    perGram: true,
    defaultName: "Plata .999 (por gramo)",
    unitLabel: "g",
  },
  "XAG-OZ": {
    yahooSymbol: "SI=F",
    perGram: false,
    defaultName: "Plata .999 (onza troy)",
    unitLabel: "oz",
  },
};

export function isMetalTicker(rawTicker: string): boolean {
  return Boolean(METAL_TICKERS[rawTicker.trim().toUpperCase()]);
}

export interface MarketQuote {
  symbol: string;
  price: number;
  currency: string;
  name: string;
}

const KNOWN_BMV_TICKERS = new Set([
  "IVVPESO",
  "NAFTRAC",
  "FMTY14",
  "FUNO11",
  "FIBRAMQ12",
  "FIBRAPL14",
  "DANHOS13",
  "FIBRAHD15",
  "FSHOP13",
  "FINN13",
  "FIHO12",
  "FNOVA17",
  "GENIUS21",
  "WALMEX",
  "AMXB",
  "FEMSAUBD",
  "GFNORTEO",
  "BIMBOA",
  "GMEXICOB",
  "CEMEXCPO",
  "GAPB",
  "ASURB",
  "OMAB",
  "TLEVISACPO",
  "GRUMAB",
  "AC",
  "KIMBERA",
  "ORBIA",
  "ALFAA",
  "PINFRA",
  "VESTA",
]);

async function queryYahooSymbol(symbol: string): Promise<MarketQuote | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FinanzasPersonal/1.0)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(4500),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            symbol?: string;
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            currency?: string;
            shortName?: string;
            longName?: string;
          };
        }>;
      };
    };
    const meta = data?.chart?.result?.[0]?.meta;
    const price = meta?.regularMarketPrice ?? meta?.chartPreviousClose;
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) {
      return null;
    }
    return {
      symbol: meta?.symbol || symbol,
      price: Number(price.toFixed(4)),
      currency: (meta?.currency || "USD").toUpperCase(),
      name: (meta?.shortName || meta?.longName || symbol).slice(0, 60),
    };
  } catch {
    return null;
  }
}

export async function fetchMarketPriceInCurrency(
  rawTicker: string,
  targetCurrency: string
): Promise<MarketQuote | null> {
  const ticker = rawTicker.trim().toUpperCase().replace(/\s+/g, "");
  if (!ticker) return null;

  const target = targetCurrency.trim().toUpperCase() || "MXN";

  // Precious metals support (Gold / Silver per gram or troy ounce)
  const metalMeta = METAL_TICKERS[ticker];
  if (metalMeta) {
    const usdOzQuote = await queryYahooSymbol(metalMeta.yahooSymbol);
    if (!usdOzQuote) return null;
    const usdPrice = metalMeta.perGram
      ? usdOzQuote.price / TROY_OUNCE_GRAMS
      : usdOzQuote.price;

    if (target === "USD") {
      return {
        symbol: ticker,
        price: Number(usdPrice.toFixed(4)),
        currency: "USD",
        name: metalMeta.defaultName,
      };
    }

    const fx = await fetchRateToMxn("USD");
    const mxnRate = fx && fx.rateToMxn > 0 ? fx.rateToMxn : 20;
    return {
      symbol: ticker,
      price: Number((usdPrice * mxnRate).toFixed(2)),
      currency: "MXN",
      name: metalMeta.defaultName,
    };
  }

  const hasSuffix = ticker.includes(".");

  let candidates: string[];
  if (hasSuffix) {
    candidates = [ticker];
  } else if (KNOWN_BMV_TICKERS.has(ticker) || /\d{2}$/.test(ticker)) {
    // Mexican FIBRAs (e.g. FMTY14, FUNO11, FIBRAMQ12) and BMV stocks/ETFs
    candidates = [`${ticker}.MX`, ticker];
  } else if (target === "MXN") {
    candidates = [`${ticker}.MX`, ticker];
  } else {
    candidates = [ticker, `${ticker}.MX`];
  }

  let quote: MarketQuote | null = null;
  for (const sym of candidates) {
    quote = await queryYahooSymbol(sym);
    if (quote) break;
  }
  if (!quote) return null;

  // Convert price to targetCurrency if Yahoo returned a different currency (e.g. USD quote for MXN position)
  if (quote.currency !== target) {
    if (target === "MXN") {
      const fx = await fetchRateToMxn(quote.currency);
      if (fx && fx.rateToMxn > 0) {
        return {
          ...quote,
          price: Number((quote.price * fx.rateToMxn).toFixed(4)),
          currency: "MXN",
        };
      }
    } else if (quote.currency === "MXN") {
      const fx = await fetchRateToMxn(target);
      if (fx && fx.rateToMxn > 0) {
        return {
          ...quote,
          price: Number((quote.price / fx.rateToMxn).toFixed(4)),
          currency: target,
        };
      }
    }
  }

  return quote;
}
