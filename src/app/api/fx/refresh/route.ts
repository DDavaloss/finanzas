import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { fetchRateToMxn } from "@/lib/fx";

const REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let force = false;
  try {
    const body = (await req.json()) as { force?: boolean };
    force = body?.force === true;
  } catch {
    // empty body is fine
  }

  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, currency, fx_updated_at FROM accounts WHERE is_archived = 0 AND UPPER(currency) != 'MXN'"
    )
    .all() as Array<{ id: number; currency: string; fx_updated_at: string }>;

  if (rows.length === 0) {
    return NextResponse.json({ updatedCount: 0, skipped: true });
  }

  const nowMs = Date.now();
  const staleRows = force
    ? rows
    : rows.filter((r) => {
        if (!r.fx_updated_at) return true;
        const ts = Date.parse(r.fx_updated_at);
        return !Number.isFinite(ts) || nowMs - ts >= REFRESH_INTERVAL_MS;
      });

  if (staleRows.length === 0) {
    return NextResponse.json({ updatedCount: 0, skipped: true });
  }

  const uniqueCurrencies = Array.from(new Set(staleRows.map((r) => r.currency.toUpperCase())));
  const rateMap = new Map<string, number>();

  await Promise.all(
    uniqueCurrencies.map(async (cur) => {
      const res = await fetchRateToMxn(cur);
      if (res && res.rateToMxn > 0) {
        rateMap.set(cur, res.rateToMxn);
      }
    })
  );

  const nowIso = new Date().toISOString();
  const updateStmt = db.prepare(
    "UPDATE accounts SET exchange_rate = ?, fx_updated_at = ? WHERE id = ?"
  );

  let updatedCount = 0;
  db.transaction(() => {
    for (const r of staleRows) {
      const rate = rateMap.get(r.currency.toUpperCase());
      if (rate !== undefined) {
        updateStmt.run(rate, nowIso, r.id);
        updatedCount++;
      }
    }
  })();

  return NextResponse.json({
    updatedCount,
    refreshedAt: nowIso,
    rates: Object.fromEntries(rateMap.entries()),
  });
}
