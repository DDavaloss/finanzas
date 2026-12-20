export type AccountType = "debit" | "credit" | "cash" | "savings" | "investment" | "crypto";
export type AccountRole = "general" | "main" | "bridge" | "yield";
export type TxType = "expense" | "income" | "transfer" | "card_payment";
export type ReimbursementStatus = "none" | "pending" | "paid";
export type InvestmentAssetType = "stock" | "etf" | "fibra" | "smart_cash" | "bond" | "other";

export interface InvestmentPosition {
  id: number;
  account_id: number;
  account_name?: string;
  account_institution?: string;
  account_currency?: string;
  account_exchange_rate?: number;
  ticker: string;
  name: string;
  asset_type: InvestmentAssetType;
  currency: string;
  shares: number;
  avg_cost_cents: number;
  current_price_cents: number;
  annual_dividend_yield: number;
  acquired_date: string;
  price_updated_at: string;
}

export interface InvestmentDividend {
  id: number;
  account_id: number;
  account_name?: string;
  position_id: number | null;
  ticker: string;
  gross_amount_cents: number;
  tax_withheld_cents: number;
  net_amount_cents: number;
  currency: string;
  pay_date: string;
  notes: string;
}

export interface InvestmentSummary {
  totalCurrentMxnCents: number;
  totalCostMxnCents: number;
  totalPnlMxnCents: number;
  totalPnlPct: number;
  monthDividendsMxnCents: number;
  yearDividendsMxnCents: number;
  allTimeDividendsMxnCents: number;
  estimatedAnnualDividendsMxnCents: number;
}

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  institution: string;
  last4: string;
  currency: string;
  balance_cents: number;
  credit_limit_cents: number;
  cutoff_day: number | null;
  payment_day: number | null;
  statement_ready_days: number | null;
  statement_checked_cycle: string;
  annual_rate: number;
  auto_yield: number;
  last_yield_date: string;
  exchange_rate: number;
  acquired_date: string;
  purchase_exchange_rate: number;
  fx_updated_at: string;
  annual_fee_cents: number;
  annual_fee_month: number | null;
  min_balance_cents: number;
  account_role: AccountRole;
  sort_order: number;
  clabe: string;
  account_number: string;
  client_number: string;
  bank_username: string;
  branch_office: string;
  card_image: string;
  color: string;
  is_archived: number;
  include_in_net_worth: number;
}

export interface ExternalAccount {
  id: number;
  person_name: string;
  bank_name: string;
  ref_type: "clabe" | "card";
  last3: string;
  clabe_ref: string;
  card_ref: string;
  color: string;
}

export interface Category {
  id: number;
  name: string;
  type: "expense" | "income";
  icon: string;
  color: string;
}

export interface Transaction {
  id: number;
  type: TxType;
  amount_cents: number;
  account_id: number;
  to_account_id: number | null;
  external_account_id: number | null;
  category_id: number | null;
  description: string;
  merchant: string;
  date: string;
  installments_total: number;
  installments_current: number;
  balance_delta_cents: number | null;
  msi_active: number;
  is_reimbursable: number;
  reimbursement_status: ReimbursementStatus;
  reimbursed_by: string;
  reimbursed_to_account_id: number | null;
  notes: string;
  account_name: string;
  account_type: AccountType;
  account_color: string;
  account_last4: string;
  account_currency: string;
  account_exchange_rate: number;
  account_card_image: string;
  to_account_name: string | null;
  to_account_type: AccountType | null;
  external_person_name?: string | null;
  external_bank_name?: string | null;
  external_ref_type?: "clabe" | "card" | null;
  external_last3?: string | null;
  external_clabe_ref?: string | null;
  external_card_ref?: string | null;
  external_color?: string | null;
  category_name: string | null;
  category_color: string | null;
}

export interface DashboardData {
  month: string;
  summary: {
    totalLiquidityCents: number;
    totalCreditDebtCents: number;
    totalCreditLimitCents: number;
    netWorthCents: number;
    monthIncomeCents: number;
    monthExpenseCents: number;
    monthMsiCents: number;
    activeMsiRemainingCents: number;
    pendingReimbursementsCents: number;
    monthThirdPartyCents: number;
    idleExcessMxnCents: number;
    yieldSummary: {
      totalPrincipalMxnCents: number;
      dailyMxnCents: number;
      monthlyMxnCents: number;
      annualMxnCents: number;
    };
  };
  accounts: Account[];
  categoryBreakdown: Array<{
    name: string;
    color: string;
    total_cents: number;
  }>;
  recentTransactions: Transaction[];
  activeMsi: Transaction[];
  pendingReimbursements: Transaction[];
}
