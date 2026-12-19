import Database from "better-sqlite3";

export function getMexicoTodayIso(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date()); // YYYY-MM-DD
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T12:00:00Z`).getTime();
  const b = new Date(`${toIso}T12:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

interface YieldAccountRow {
  id: number;
  name: string;
  institution: string;
  balance_cents: number;
  annual_rate: number;
  last_yield_date: string;
}

/**
 * Idempotently accrues daily compound yield for all active non-credit accounts
 * that have `auto_yield = 1`, `annual_rate > 0`, and `balance_cents > 0`.
 * Safe to call on every GET /api/dashboard or GET /api/accounts request.
 */
export function applyDailyYieldAccrual(db: Database.Database): number {
  const today = getMexicoTodayIso();

  const accounts = db
    .prepare(
      `SELECT id, name, institution, balance_cents, annual_rate, last_yield_date
       FROM accounts
       WHERE is_archived = 0
         AND type != 'credit'
         AND auto_yield = 1
         AND annual_rate > 0
         AND balance_cents > 0`
    )
    .all() as YieldAccountRow[];

  if (accounts.length === 0) return 0;

  const yieldCategory = db
    .prepare(
      "SELECT id FROM categories WHERE type = 'income' AND LOWER(name) LIKE '%rendimiento%' LIMIT 1"
    )
    .get() as { id: number } | undefined;

  let totalAccountsUpdated = 0;

  db.transaction(() => {
    const updateAccStmt = db.prepare(
      "UPDATE accounts SET balance_cents = balance_cents + ?, last_yield_date = ? WHERE id = ?"
    );
    const initDateStmt = db.prepare(
      "UPDATE accounts SET last_yield_date = ? WHERE id = ?"
    );
    const insertTxStmt = db.prepare(
      `INSERT INTO transactions (
        type, amount_cents, account_id, to_account_id, category_id,
        description, merchant, date, installments_total, installments_current,
        balance_delta_cents, msi_active, notes, source
      ) VALUES ('income', ?, ?, NULL, ?, ?, ?, ?, 1, 1, ?, 0, 'Abono automático diario', 'auto_yield')`
    );

    for (const acc of accounts) {
      if (!acc.last_yield_date || !/^\d{4}-\d{2}-\d{2}$/.test(acc.last_yield_date)) {
        initDateStmt.run(today, acc.id);
        continue;
      }

      if (acc.last_yield_date >= today) continue;

      const rawDays = diffDaysIso(acc.last_yield_date, today);
      if (rawDays <= 0) continue;

      const days = Math.min(rawDays, 365);
      const dailyRate = acc.annual_rate / 100 / 365;
      let simulated = acc.balance_cents;
      for (let i = 0; i < days; i++) {
        simulated += simulated * dailyRate;
      }
      const earnedCents = Math.round(simulated - acc.balance_cents);

      if (earnedCents > 0) {
        updateAccStmt.run(earnedCents, today, acc.id);
        const labelDays = days === 1 ? "1 día" : `${days} días`;
        insertTxStmt.run(
          earnedCents,
          acc.id,
          yieldCategory?.id || null,
          `Rendimiento automático (${labelDays}, ${acc.annual_rate}% anual)`,
          (acc.institution || acc.name).slice(0, 80),
          today,
          earnedCents
        );
        totalAccountsUpdated++;
      } else {
        // Balance too small to earn 1 cent today; keep last_yield_date at previous day
        // so fractional cents keep accumulating until they cross 1 cent!
      }
    }
  })();

  return totalAccountsUpdated;
}
