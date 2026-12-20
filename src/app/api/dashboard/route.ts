import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { calculateYieldCents, getCurrentMonthPrefix } from "@/lib/format";
import { applyDailyYieldAccrual } from "@/lib/yield-accrual";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const monthParam = url.searchParams.get("month");
  const month =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : getCurrentMonthPrefix();

  const db = getDb();
  applyDailyYieldAccrual(db);

  const accounts = db
    .prepare("SELECT * FROM accounts WHERE is_archived = 0 ORDER BY sort_order ASC, id ASC")
    .all() as Array<{
    id: number;
    name: string;
    type: string;
    institution: string;
    last4: string;
    currency: string;
    balance_cents: number;
    credit_limit_cents: number;
    cutoff_day: number | null;
    payment_day: number | null;
    annual_rate: number;
    exchange_rate: number;
    annual_fee_cents: number;
    annual_fee_month: number | null;
    min_balance_cents: number;
    account_role: string;
    color: string;
    include_in_net_worth?: number;
  }>;

  let totalLiquidityCents = 0;
  let totalCreditDebtCents = 0;
  let totalCreditLimitCents = 0;
  let idleExcessMxnCents = 0;
  const yieldSummary = {
    totalPrincipalMxnCents: 0,
    dailyMxnCents: 0,
    monthlyMxnCents: 0,
    annualMxnCents: 0,
  };

  for (const acc of accounts) {
    const fx = acc.exchange_rate || 1;
    if (acc.type === "credit") {
      totalCreditDebtCents += Math.round(acc.balance_cents * fx);
      totalCreditLimitCents += Math.round(acc.credit_limit_cents * fx);
    } else {
      const balanceMxn = Math.round(acc.balance_cents * fx);
      const countInNetWorth = acc.include_in_net_worth !== 0;
      if (countInNetWorth) {
        totalLiquidityCents += balanceMxn;
        if (acc.min_balance_cents > 0 && acc.annual_rate === 0 && acc.balance_cents > acc.min_balance_cents) {
          idleExcessMxnCents += Math.round((acc.balance_cents - acc.min_balance_cents) * fx);
        }
      }
      if (acc.annual_rate > 0 && acc.balance_cents > 0) {
        const y = calculateYieldCents(balanceMxn, acc.annual_rate);
        yieldSummary.totalPrincipalMxnCents += balanceMxn;
        yieldSummary.dailyMxnCents += y.dailyCents;
        yieldSummary.monthlyMxnCents += y.monthlyCents;
        yieldSummary.annualMxnCents += y.annualCents;
      }
    }
  }

  const activeMsi = db
    .prepare(
      `SELECT t.*,
              a.name as account_name, a.type as account_type, a.color as account_color, a.last4 as account_last4,
              a.currency as account_currency, a.exchange_rate as account_exchange_rate,
              a.card_image as account_card_image,
              ta.name as to_account_name, ta.type as to_account_type,
              c.name as category_name, c.color as category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.type = 'expense' AND t.installments_total > 1 AND t.msi_active = 1
       ORDER BY t.date DESC, t.id DESC`
    )
    .all() as Array<{
    amount_cents: number;
    installments_total: number;
    installments_current: number;
    account_exchange_rate: number;
  }>;

  let activeMsiRemainingCents = 0;
  for (const tx of activeMsi) {
    const remaining = Math.max(0, tx.installments_total - tx.installments_current + 1);
    activeMsiRemainingCents += Math.round(
      ((tx.amount_cents * remaining) / tx.installments_total) * (tx.account_exchange_rate || 1)
    );
  }

  const incomeRow = db
    .prepare(
      `SELECT COALESCE(SUM(ROUND(t.amount_cents * COALESCE(a.exchange_rate, 1))), 0) as income_cents
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       WHERE t.type = 'income' AND t.is_reimbursable = 0 AND t.date LIKE ?`
    )
    .get(`${month}-%`) as { income_cents: number };

  const regularExpenses = db
    .prepare(
      `SELECT ROUND(t.amount_cents * COALESCE(a.exchange_rate, 1)) as amount_mxn_cents,
              COALESCE(c.name, 'Sin categoría') as cat_name,
              COALESCE(c.color, '#64748b') as cat_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.type = 'expense' AND t.is_reimbursable = 0 AND t.installments_total <= 1 AND t.date LIKE ?`
    )
    .all(`${month}-%`) as Array<{
    amount_mxn_cents: number;
    cat_name: string;
    cat_color: string;
  }>;

  const msiForMonth = db
    .prepare(
      `SELECT t.amount_cents, t.installments_total, COALESCE(a.exchange_rate, 1) as fx,
              COALESCE(c.name, 'Sin categoría') as cat_name,
              COALESCE(c.color, '#64748b') as cat_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.type = 'expense'
         AND t.is_reimbursable = 0
         AND t.installments_total > 1
         AND ((t.msi_active = 1 AND substr(t.date, 1, 7) <= ?) OR (t.msi_active = 0 AND t.date LIKE ?))`
    )
    .all(month, `${month}-%`) as Array<{
    amount_cents: number;
    installments_total: number;
    fx: number;
    cat_name: string;
    cat_color: string;
  }>;

  const thirdPartyRow = db
    .prepare(
      `SELECT COALESCE(SUM(ROUND(t.amount_cents * COALESCE(a.exchange_rate, 1))), 0) as third_party_cents
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       WHERE t.type = 'expense' AND t.is_reimbursable = 1 AND t.date LIKE ?`
    )
    .get(`${month}-%`) as { third_party_cents: number };

  const pendingReimbursements = db
    .prepare(
      `SELECT t.*,
              a.name as account_name, a.type as account_type, a.color as account_color, a.last4 as account_last4,
              a.currency as account_currency, a.exchange_rate as account_exchange_rate,
              a.card_image as account_card_image,
              ta.name as to_account_name, ta.type as to_account_type,
              c.name as category_name, c.color as category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.type = 'expense' AND t.is_reimbursable = 1 AND t.reimbursement_status = 'pending'
       ORDER BY t.date DESC, t.id DESC`
    )
    .all() as Array<{
    amount_cents: number;
    account_exchange_rate: number;
  }>;

  let pendingReimbursementsCents = 0;
  for (const row of pendingReimbursements) {
    pendingReimbursementsCents += Math.round(row.amount_cents * (row.account_exchange_rate || 1));
  }

  const catMap = new Map<string, { name: string; color: string; total_cents: number }>();
  let regularExpenseCents = 0;
  for (const row of regularExpenses) {
    regularExpenseCents += row.amount_mxn_cents;
    const prev = catMap.get(row.cat_name);
    if (prev) {
      prev.total_cents += row.amount_mxn_cents;
    } else {
      catMap.set(row.cat_name, {
        name: row.cat_name,
        color: row.cat_color,
        total_cents: row.amount_mxn_cents,
      });
    }
  }

  let monthMsiCents = 0;
  for (const row of msiForMonth) {
    const monthlyMxn = Math.round((row.amount_cents / row.installments_total) * row.fx);
    monthMsiCents += monthlyMxn;
    const prev = catMap.get(row.cat_name);
    if (prev) {
      prev.total_cents += monthlyMxn;
    } else {
      catMap.set(row.cat_name, {
        name: row.cat_name,
        color: row.cat_color,
        total_cents: monthlyMxn,
      });
    }
  }

  const categoryBreakdown = Array.from(catMap.values()).sort(
    (a, b) => b.total_cents - a.total_cents
  );

  const recentTransactions = db
    .prepare(
      `SELECT t.*,
              a.name as account_name, a.type as account_type, a.color as account_color, a.last4 as account_last4,
              a.currency as account_currency, a.exchange_rate as account_exchange_rate,
              a.card_image as account_card_image,
              ta.name as to_account_name, ta.type as to_account_type,
              ea.person_name as external_person_name, ea.bank_name as external_bank_name,
              ea.ref_type as external_ref_type, ea.last3 as external_last3,
              ea.clabe_ref as external_clabe_ref, ea.card_ref as external_card_ref,
              ea.color as external_color,
              c.name as category_name, c.color as category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN external_accounts ea ON ea.id = t.external_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       ORDER BY t.date DESC, t.id DESC
       LIMIT 12`
    )
    .all();

  return NextResponse.json({
    month,
    summary: {
      totalLiquidityCents,
      totalCreditDebtCents,
      totalCreditLimitCents,
      netWorthCents: totalLiquidityCents - totalCreditDebtCents,
      monthIncomeCents: incomeRow.income_cents,
      monthExpenseCents: regularExpenseCents + monthMsiCents,
      monthMsiCents,
      activeMsiRemainingCents,
      pendingReimbursementsCents,
      monthThirdPartyCents: thirdPartyRow.third_party_cents,
      idleExcessMxnCents,
      yieldSummary,
    },
    accounts,
    categoryBreakdown,
    recentTransactions,
    activeMsi,
    pendingReimbursements,
  });
}
