"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  ArrowLeftRight,
  CreditCard,
  Shield,
  Plus,
  LogOut,
  TrendingUp,
  TrendingDown,
  Wallet,
  Search,
  Trash2,
  Loader2,
  Sparkles,
  CalendarClock,
  AlertTriangle,
  Lightbulb,
  HandCoins,
  CalendarDays,
  BellRing,
  SlidersHorizontal,
  FileText,
  Coins,
  RefreshCw,
} from "lucide-react";
import { AuthUser } from "@/lib/auth";
import {
  Account,
  Category,
  DashboardData,
  ExternalAccount,
  InvestmentSummary,
  Transaction,
  TxType,
} from "@/types/finance";
import {
  formatDateEs,
  formatMoney,
  getCurrentMonthPrefix,
  MONTH_NAMES_ES,
} from "@/lib/format";
import {
  formatShortDateEs,
  getNextCardCycleInfo,
  getStatementReminderInfo,
} from "@/lib/mx-calendar";
import { formatExternalRefLabel } from "@/lib/bank-colors";
import { computeFxPerformance } from "@/lib/fx";
import { usePrivacyDigits, usePrivacyMode } from "@/lib/privacy";
import TransactionModal from "./TransactionModal";
import AccountsTab from "./AccountsTab";
import SecurityTab from "./SecurityTab";
import SettingsTab from "./SettingsTab";
import ThemeToggle from "./ThemeToggle";
import PrivacyToggle from "./PrivacyToggle";
import AccountSelect from "./AccountSelect";

type TabKey = "dashboard" | "transactions" | "accounts" | "settings" | "security";

interface FinanceAppProps {
  user: AuthUser;
}

export default function FinanceApp({ user }: FinanceAppProps) {
  const privacyMode = usePrivacyMode();
  const privacyDigits = usePrivacyDigits();
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [month, setMonth] = useState(getCurrentMonthPrefix());
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [externalAccounts, setExternalAccounts] = useState<ExternalAccount[]>([]);
  const [investmentSummary, setInvestmentSummary] = useState<InvestmentSummary | null>(null);
  const [investmentCount, setInvestmentCount] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<string>("");
  const [filterReimbursable, setFilterReimbursable] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [fxRefreshing, setFxRefreshing] = useState(false);
  const fxAutoCheckedRef = useRef(false);
  const invAutoCheckedRef = useRef(false);
  const [showTxModal, setShowTxModal] = useState(false);
  const [defaultTxType, setDefaultTxType] = useState<TxType>("expense");
  const [defaultToAccountId, setDefaultToAccountId] = useState<string | undefined>(undefined);
  const [importAccountId, setImportAccountId] = useState<string | undefined>(undefined);
  const [dismissingStatementId, setDismissingStatementId] = useState<number | null>(null);
  const [updatingMsiId, setUpdatingMsiId] = useState<number | null>(null);
  const [collectingTxId, setCollectingTxId] = useState<number | null>(null);
  const [collectDestAccountId, setCollectDestAccountId] = useState<string>("");
  const [collectingLoading, setCollectingLoading] = useState(false);

  const fetchAll = useCallback(async () => {
    const [dashRes, accRes, extRes, invRes, catRes, txRes] = await Promise.all([
      fetch(`/api/dashboard?month=${encodeURIComponent(month)}`),
      fetch("/api/accounts"),
      fetch("/api/external-accounts"),
      fetch("/api/investments"),
      fetch("/api/categories"),
      fetch(
        `/api/transactions?month=${encodeURIComponent(month)}&type=${encodeURIComponent(
          filterType
        )}&reimbursable=${encodeURIComponent(filterReimbursable)}&search=${encodeURIComponent(
          search
        )}`
      ),
    ]);

    if (dashRes.status === 401) {
      window.location.reload();
      return null;
    }

    const [dashData, accData, extData, invData, catData, txData] = await Promise.all([
      dashRes.json(),
      accRes.json(),
      extRes.ok ? extRes.json() : Promise.resolve({ externalAccounts: [] }),
      invRes.ok ? invRes.json() : Promise.resolve({ positions: [], summary: null }),
      catRes.json(),
      txRes.json(),
    ]);

    return { dashData, accData, extData, invData, catData, txData };
  }, [month, filterType, filterReimbursable, search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAll();
      if (!res) return;
      setDashboard(res.dashData);
      setAccounts(res.accData.accounts || []);
      setExternalAccounts(res.extData.externalAccounts || []);
      setInvestmentSummary(res.invData.summary || null);
      setInvestmentCount((res.invData.positions || []).length);
      setCategories(res.catData.categories || []);
      setTransactions(res.txData.transactions || []);
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    let active = true;
    fetchAll()
      .then((res) => {
        if (!active || !res) return;
        setDashboard(res.dashData);
        setAccounts(res.accData.accounts || []);
        setExternalAccounts(res.extData.externalAccounts || []);
        setInvestmentSummary(res.invData.summary || null);
        setInvestmentCount((res.invData.positions || []).length);
        setCategories(res.catData.categories || []);
        setTransactions(res.txData.transactions || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAll]);

  useEffect(() => {
    if (fxAutoCheckedRef.current) return;
    const hasForeign = accounts.some(
      (a) => a.is_archived === 0 && a.currency.toUpperCase() !== "MXN"
    );
    if (!hasForeign) return;
    fxAutoCheckedRef.current = true;
    fetch("/api/fx/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: false }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.updatedCount > 0) {
          loadData();
        }
      })
      .catch(() => {});
  }, [accounts, loadData]);

  useEffect(() => {
    if (invAutoCheckedRef.current) return;
    if (investmentCount <= 0) return;
    invAutoCheckedRef.current = true;
    fetch("/api/investments/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: false }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.updatedCount > 0) {
          loadData();
        }
      })
      .catch(() => {});
  }, [investmentCount, loadData]);

  async function handleRefreshFx() {
    setFxRefreshing(true);
    try {
      const res = await fetch("/api/fx/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      if (res.ok) {
        await loadData();
      }
    } finally {
      setFxRefreshing(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.reload();
  }

  async function handleDeleteTx(id: number) {
    if (!confirm("¿Eliminar este movimiento? Se revertirá el saldo en la cuenta.")) return;
    await fetch(`/api/transactions/${id}`, { method: "DELETE" });
    loadData();
  }

  async function handleMsiAction(tx: Transaction) {
    setUpdatingMsiId(tx.id);
    try {
      const isLastMonth = tx.installments_current >= tx.installments_total;
      const body = isLastMonth
        ? { msiActive: false }
        : { installmentsCurrent: tx.installments_current + 1 };

      await fetch(`/api/transactions/${tx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await loadData();
    } finally {
      setUpdatingMsiId(null);
    }
  }

  function startCollect(txId: number) {
    if (collectingTxId === txId) {
      setCollectingTxId(null);
      return;
    }
    const firstNonCredit = accounts.find((a) => a.type !== "credit");
    setCollectDestAccountId(firstNonCredit ? String(firstNonCredit.id) : "");
    setCollectingTxId(txId);
  }

  async function confirmCollect(txId: number) {
    setCollectingLoading(true);
    try {
      await fetch(`/api/transactions/${txId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reimbursementStatus: "paid",
          reimburseToAccountId: collectDestAccountId ? Number(collectDestAccountId) : null,
        }),
      });
      setCollectingTxId(null);
      await loadData();
    } finally {
      setCollectingLoading(false);
    }
  }

  function openNewTx(t: TxType = "expense", toAccId?: string) {
    setDefaultTxType(t);
    setDefaultToAccountId(toAccId);
    setShowTxModal(true);
  }

  async function handleMarkStatementChecked(cardId: number, cycleKey: string) {
    setDismissingStatementId(cardId);
    try {
      await fetch(`/api/accounts/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statementCheckedCycle: cycleKey }),
      });
      await loadData();
    } finally {
      setDismissingStatementId(null);
    }
  }

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: "dashboard", label: "Resumen", icon: <LayoutDashboard className="w-5 h-5" /> },
    { key: "transactions", label: "Movimientos", icon: <ArrowLeftRight className="w-5 h-5" /> },
    { key: "accounts", label: "Cuentas", icon: <CreditCard className="w-5 h-5" /> },
    { key: "settings", label: "Ajustes", icon: <SlidersHorizontal className="w-5 h-5" /> },
    { key: "security", label: "Seguridad", icon: <Shield className="w-5 h-5" /> },
  ];

  const summary = dashboard?.summary;
  const maxCatCents = dashboard?.categoryBreakdown?.[0]?.total_cents || 1;
  const nonCreditAccounts = accounts.filter((a) => a.type !== "credit");
  const accountsAtRisk = accounts.filter(
    (a) => a.type !== "credit" && a.min_balance_cents > 0 && a.balance_cents < a.min_balance_cents
  );
  const creditCards = accounts
    .filter((a) => a.type === "credit")
    .sort((a, b) => {
      const da =
        getNextCardCycleInfo(a.cutoff_day, a.payment_day, a.institution, a.name).daysToPayment ??
        999;
      const db =
        getNextCardCycleInfo(b.cutoff_day, b.payment_day, b.institution, b.name).daysToPayment ??
        999;
      return da - db;
    });
  const urgentCreditCards = creditCards
    .map((card) => ({
      card,
      cycle: getNextCardCycleInfo(card.cutoff_day, card.payment_day, card.institution, card.name),
    }))
    .filter(
      ({ card, cycle }) =>
        card.balance_cents > 0 &&
        cycle.daysToPayment !== null &&
        cycle.daysToPayment <= 2
    );
  const dueStatementCards = creditCards
    .map((card) => ({
      card,
      info: getStatementReminderInfo(
        card.cutoff_day,
        card.institution,
        card.name,
        card.statement_ready_days
      ),
    }))
    .filter(
      (
        entry
      ): entry is {
        card: Account;
        info: NonNullable<ReturnType<typeof getStatementReminderInfo>>;
      } =>
        Boolean(
          entry.info &&
            entry.info.isDue &&
            entry.card.statement_checked_cycle !== entry.info.cycleKey
        )
    );
  const currentMonthNum = new Date().getMonth() + 1;
  const nextMonthNum = currentMonthNum === 12 ? 1 : currentMonthNum + 1;

  function renderReimbBadge(tx: Transaction) {
    if (tx.is_reimbursable !== 1) return null;
    if (tx.type === "income") {
      return (
        <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10px] font-semibold">
          Reembolso{tx.reimbursed_by ? ` • ${tx.reimbursed_by}` : ""}
        </span>
      );
    }
    if (tx.reimbursement_status === "pending") {
      return (
        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
          Por cobrar{tx.reimbursed_by ? ` • ${tx.reimbursed_by}` : ""}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
        Pagado por fuera{tx.reimbursed_by ? ` • ${tx.reimbursed_by}` : ""}
      </span>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip flex flex-col md:flex-row bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-950/80 border-r border-slate-200 dark:border-slate-800/80 p-5 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 font-bold">
              $
            </div>
            <div>
              <p className="font-bold text-slate-900 dark:text-white leading-none">Finanzas</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                gastos.ddavalos.me
              </p>
            </div>
          </div>

          <button
            onClick={() => openNewTx("expense")}
            className="w-full py-3 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-500/10 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Nuevo movimiento
          </button>

          <nav className="space-y-1">
            {navItems.map((item) => (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  tab === item.key
                    ? "bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-white"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-900"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-3">
          <PrivacyToggle variant="full" />
          <ThemeToggle variant="segmented" />
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
          >
            <LogOut className="w-5 h-5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full md:pl-64 pb-24 md:pb-10">
        {/* Top Mobile Header */}
        <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#090d16]/85 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800/70 px-3.5 sm:px-8 py-3.5 pt-safe flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="md:hidden w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 font-bold text-sm shrink-0">
              $
            </span>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight truncate">
                {navItems.find((i) => i.key === tab)?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {(tab === "dashboard" || tab === "transactions") && (
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-[126px] sm:w-auto min-w-0 px-2 sm:px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            )}
            <PrivacyToggle variant="compact" />
            <div className="md:hidden">
              <ThemeToggle variant="compact" />
            </div>
            <button
              onClick={handleLogout}
              className="md:hidden p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300"
              aria-label="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="p-3.5 sm:p-6 lg:p-8 max-w-5xl mx-auto w-full min-w-0">
          {loading && !dashboard ? (
            <div className="flex items-center justify-center py-20 text-slate-500 dark:text-slate-400 gap-2">
              <Loader2 className="w-5 h-5 animate-spin" /> Cargando...
            </div>
          ) : (
            <>
              {tab === "dashboard" && summary && (
                <div className="space-y-6">
                  {/* Top Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-3xl bg-gradient-to-br from-emerald-500/15 via-white to-white dark:from-emerald-500/15 dark:via-slate-900 dark:to-slate-900 border border-emerald-500/30 dark:border-emerald-500/25 shadow-sm dark:shadow-none p-5">
                      <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-300 mb-2">
                        <span>Patrimonio Neto (MXN)</span>
                        <Wallet className="w-4 h-4" />
                      </div>
                      <p className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
                        {formatMoney(summary.netWorthCents, "MXN", privacyMode, privacyDigits)}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">
                        Liquidez:{" "}
                        {formatMoney(
                          summary.totalLiquidityCents,
                          "MXN",
                          privacyMode,
                          privacyDigits
                        )}
                      </p>
                    </div>

                    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5">
                      <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 mb-2">
                        <span>Ingresos del mes</span>
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <p className="text-2xl font-bold text-slate-900 dark:text-white">
                        {formatMoney(summary.monthIncomeCents, "MXN", privacyMode, privacyDigits)}
                      </p>
                      <button
                        onClick={() => openNewTx("income")}
                        className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        + Registrar ingreso
                      </button>
                    </div>

                    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5">
                      <div className="flex items-center justify-between text-xs text-rose-600 dark:text-rose-400 mb-2">
                        <span>Gastos del mes</span>
                        <TrendingDown className="w-4 h-4" />
                      </div>
                      <p className="text-2xl font-bold text-slate-900 dark:text-white">
                        {formatMoney(summary.monthExpenseCents, "MXN", privacyMode, privacyDigits)}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                        Deuda TDC:{" "}
                        {formatMoney(
                          summary.totalCreditDebtCents,
                          "MXN",
                          privacyMode,
                          privacyDigits
                        )}
                      </p>
                      {summary.monthMsiCents > 0 && (
                        <p className="text-[11px] text-indigo-600 dark:text-indigo-300 mt-1">
                          Mensualidades MSI este mes:{" "}
                          {formatMoney(summary.monthMsiCents, "MXN", privacyMode, privacyDigits)}
                        </p>
                      )}
                      {summary.monthThirdPartyCents > 0 && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-300 mt-1">
                          Por fuera / Terceros:{" "}
                          {formatMoney(
                            summary.monthThirdPartyCents,
                            "MXN",
                            privacyMode,
                            privacyDigits
                          )}{" "}
                          (excluido)
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Quick Actions Mobile */}
                  <div className="grid grid-cols-2 sm:hidden gap-3">
                    <button
                      onClick={() => openNewTx("expense")}
                      className="py-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-semibold text-sm flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" /> Gasto
                    </button>
                    <button
                      onClick={() => openNewTx("income")}
                      className="py-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold text-sm flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" /> Ingreso
                    </button>
                  </div>

                  {/* Payment Due (<=2 days), Statement Ready, Minimum Balance & SOFIPO Strategy Alerts */}
                  {(urgentCreditCards.length > 0 ||
                    dueStatementCards.length > 0 ||
                    accountsAtRisk.length > 0 ||
                    summary.idleExcessMxnCents > 0) && (
                    <div className="space-y-3">
                      {dueStatementCards.length > 0 && (
                        <div className="rounded-3xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/35 p-4 space-y-3">
                          <div className="flex items-center gap-2 text-indigo-900 dark:text-indigo-200">
                            <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <div>
                              <p className="text-sm font-bold leading-tight">
                                Estado de cuenta listo para descargar y subir (.md)
                              </p>
                              <p className="text-[11px] text-indigo-700/90 dark:text-indigo-300/90">
                                Calculado en días hábiles bancarios CNBV tras tu fecha de corte.
                              </p>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {dueStatementCards.map(({ card, info }) => (
                              <div
                                key={card.id}
                                className="p-3 rounded-2xl bg-white/85 dark:bg-slate-950/75 border border-indigo-200 dark:border-indigo-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {card.card_image && (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={card.card_image}
                                      alt={card.name}
                                      className="w-10 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                      {card.name}
                                      {card.last4 ? ` ••${card.last4}` : ""}
                                    </p>
                                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                      Corte: <strong>{formatShortDateEs(info.cutoffDate)}</strong> •
                                      Disponible:{" "}
                                      <strong>{formatShortDateEs(info.readyDate)}</strong> (
                                      {info.delayBusinessDays}d hábiles
                                      {info.adjustedForNonBusinessDays
                                        ? " • recorrido por inhábil"
                                        : ""}
                                      )
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setImportAccountId(String(card.id));
                                      setTab("settings");
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer transition"
                                  >
                                    Subir .md
                                  </button>
                                  <button
                                    type="button"
                                    disabled={dismissingStatementId === card.id}
                                    onClick={() =>
                                      handleMarkStatementChecked(card.id, info.cycleKey)
                                    }
                                    className="px-3 py-1.5 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    {dismissingStatementId === card.id ? "..." : "Ya lo subí"}
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {urgentCreditCards.length > 0 && (
                        <div className="rounded-3xl bg-rose-50 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 p-4 space-y-3">
                          <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200">
                            <BellRing className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                            <div>
                              <p className="text-sm font-bold leading-tight">
                                Pago próximo de tarjeta de crédito (2 días o menos)
                              </p>
                              <p className="text-[11px] text-rose-700/90 dark:text-rose-300/90">
                                Realiza tu pago a tiempo para evitar intereses o comisiones.
                              </p>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {urgentCreditCards.map(({ card, cycle }) => {
                              const badgeLabel =
                                cycle.daysToPayment === 0
                                  ? "Vence HOY"
                                  : cycle.daysToPayment === 1
                                  ? "Vence MAÑANA"
                                  : `Vence en ${cycle.daysToPayment} días`;
                              return (
                                <div
                                  key={card.id}
                                  className="p-3 rounded-2xl bg-white/85 dark:bg-slate-950/75 border border-rose-200 dark:border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {card.card_image && (
                                      /* eslint-disable-next-line @next/next/no-img-element */
                                      <img
                                        src={card.card_image}
                                        alt={card.name}
                                        className="w-10 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                                      />
                                    )}
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                          {card.name}
                                          {card.last4 ? ` ••${card.last4}` : ""}
                                        </p>
                                        <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                                          {badgeLabel}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                        Límite:{" "}
                                        <strong>
                                          {cycle.paymentDate
                                            ? formatShortDateEs(cycle.paymentDate)
                                            : "Próximo"}
                                        </strong>{" "}
                                        • Deuda:{" "}
                                        <strong className="font-mono text-rose-700 dark:text-rose-300">
                                          {formatMoney(
                                            card.balance_cents,
                                            card.currency,
                                            privacyMode,
                                            privacyDigits
                                          )}
                                        </strong>
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => openNewTx("card_payment", String(card.id))}
                                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition cursor-pointer shrink-0"
                                  >
                                    Registrar pago
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {accountsAtRisk.length > 0 && (
                        <div className="rounded-3xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 p-4 flex items-start gap-3">
                          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                          <div className="space-y-1 text-xs">
                            <p className="font-semibold text-rose-800 dark:text-rose-200">
                              Alerta de saldo mínimo (evita comisión por manejo de cuenta)
                            </p>
                            {accountsAtRisk.map((acc) => (
                              <p key={acc.id} className="text-rose-700 dark:text-rose-300/90">
                                • <strong>{acc.name}</strong>: tienes{" "}
                                {formatMoney(
                                  acc.balance_cents,
                                  acc.currency,
                                  privacyMode,
                                  privacyDigits
                                )}
                                , faltan{" "}
                                <strong>
                                  {formatMoney(
                                    acc.min_balance_cents - acc.balance_cents,
                                    acc.currency,
                                    privacyMode,
                                    privacyDigits
                                  )}
                                </strong>{" "}
                                para cubrir el mínimo de{" "}
                                {formatMoney(
                                  acc.min_balance_cents,
                                  acc.currency,
                                  privacyMode,
                                  privacyDigits
                                )}
                                .
                              </p>
                            ))}
                          </div>
                        </div>
                      )}

                      {summary.idleExcessMxnCents > 0 && (
                        <div className="rounded-3xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 p-4 flex items-start gap-3">
                          <Lightbulb className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                          <div className="text-xs space-y-0.5">
                            <p className="font-semibold text-sky-800 dark:text-sky-200">
                              Dinero excedente sin rendimiento:{" "}
                              {formatMoney(
                                summary.idleExcessMxnCents,
                                "MXN",
                                privacyMode,
                                privacyDigits
                              )}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">
                              Es el saldo arriba de tus mínimos en cuentas al 0%. Puedes moverlo a
                              tus SOFIPOs (Openbank / MercadoPago) para generar rendimiento diario.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pending Reimbursements ("Por fuera / Terceros") */}
                  {dashboard.pendingReimbursements && dashboard.pendingReimbursements.length > 0 && (
                    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-amber-300 dark:border-amber-500/30 shadow-sm dark:shadow-none p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <HandCoins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <h3 className="font-semibold text-slate-900 dark:text-white">
                            Por cobrar (Gastos por fuera / Terceros)
                          </h3>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Total pendiente:{" "}
                          <strong className="text-amber-700 dark:text-amber-300 font-mono">
                            {formatMoney(
                              summary.pendingReimbursementsCents,
                              "MXN",
                              privacyMode,
                              privacyDigits
                            )}
                          </strong>
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {dashboard.pendingReimbursements.map((tx) => {
                          const curr = tx.account_currency || "MXN";
                          const isCollecting = collectingTxId === tx.id;
                          return (
                            <div
                              key={tx.id}
                              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {tx.account_card_image && (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={tx.account_card_image}
                                      alt={tx.account_name}
                                      className="w-9 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                      {tx.description}
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                      {formatDateEs(tx.date)} • {tx.account_name}
                                      {tx.reimbursed_by ? ` • Paga: ${tx.reimbursed_by}` : ""}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2.5 shrink-0">
                                  <span className="text-sm font-mono font-semibold text-amber-700 dark:text-amber-300">
                                    {formatMoney(tx.amount_cents, curr, privacyMode, privacyDigits)}
                                  </span>
                                  <button
                                    onClick={() => startCollect(tx.id)}
                                    className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                                  >
                                    {isCollecting ? "Cancelar" : "Cobrar"}
                                  </button>
                                </div>
                              </div>

                              {isCollecting && (
                                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                                  <div className="flex-1">
                                    <AccountSelect
                                      accounts={nonCreditAccounts}
                                      value={collectDestAccountId}
                                      onChange={setCollectDestAccountId}
                                      emptyOptionLabel="Solo marcar pagado (sin mover saldo)"
                                      compact
                                    />
                                  </div>
                                  <button
                                    onClick={() => confirmCollect(tx.id)}
                                    disabled={collectingLoading}
                                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    {collectingLoading ? "Guardando..." : "Confirmar cobro"}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Credit Card Calendar (Cut-off, Payment Due, Annual Fee) */}
                  {creditCards.length > 0 && (
                    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                          <h3 className="font-semibold text-slate-900 dark:text-white">
                            Calendario de Tarjetas (Corte, Pago y Anualidad)
                          </h3>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {creditCards.map((card) => {
                          const cycle = getNextCardCycleInfo(
                            card.cutoff_day,
                            card.payment_day,
                            card.institution,
                            card.name
                          );
                          const daysToPay = cycle.daysToPayment;
                          const daysToCut = cycle.daysToCutoff;
                          const isAnnualDueSoon =
                            card.annual_fee_cents > 0 &&
                            (card.annual_fee_month === currentMonthNum ||
                              card.annual_fee_month === nextMonthNum);

                          let annualText = "Sin anualidad";
                          if (card.annual_fee_cents > 0) {
                            const feeStr = formatMoney(
                              card.annual_fee_cents,
                              card.currency,
                              privacyMode,
                              privacyDigits
                            );
                            if (card.annual_fee_month === 0) {
                              annualText = `${feeStr}/año (mensual)`;
                            } else if (
                              card.annual_fee_month !== null &&
                              card.annual_fee_month >= 1 &&
                              card.annual_fee_month <= 12
                            ) {
                              annualText = `${feeStr} en ${MONTH_NAMES_ES[card.annual_fee_month - 1]}`;
                            } else {
                              annualText = feeStr;
                            }
                          }

                          return (
                            <div
                              key={card.id}
                              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {card.card_image && (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={card.card_image}
                                      alt={card.name}
                                      className="w-11 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {card.name}
                                      {card.last4 && (
                                        <span className="text-slate-500 dark:text-slate-400 font-mono text-xs ml-1.5">
                                          ••{card.last4}
                                        </span>
                                      )}
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      Deuda:{" "}
                                      <strong className="text-rose-600 dark:text-rose-300 font-mono">
                                        {formatMoney(
                                          card.balance_cents,
                                          card.currency,
                                          privacyMode,
                                          privacyDigits
                                        )}
                                      </strong>
                                    </p>
                                  </div>
                                </div>
                                {daysToPay !== null && (
                                  <span
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                                      daysToPay <= 2
                                        ? "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                                        : daysToPay <= 5
                                        ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                                        : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                    }`}
                                  >
                                    {daysToPay === 0
                                      ? "Paga hoy"
                                      : `Pago en ${daysToPay}d`}
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-[11px]">
                                <div>
                                  <span className="text-slate-500 block">Corte</span>
                                  <span className="text-slate-800 dark:text-slate-200 font-medium">
                                    {cycle.cutoffDate
                                      ? `${formatShortDateEs(cycle.cutoffDate)} (${daysToCut}d)`
                                      : "Sin definir"}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500 block">Pago límite</span>
                                  <span
                                    className={`font-medium ${
                                      daysToPay !== null && daysToPay <= 2
                                        ? "text-rose-600 dark:text-rose-300"
                                        : daysToPay !== null && daysToPay <= 5
                                        ? "text-amber-700 dark:text-amber-300"
                                        : "text-slate-800 dark:text-slate-200"
                                    }`}
                                  >
                                    {cycle.paymentDate
                                      ? formatShortDateEs(cycle.paymentDate)
                                      : "Sin definir"}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-500 block">Anualidad</span>
                                  <span
                                    className={`font-medium ${
                                      isAnnualDueSoon
                                        ? "text-amber-700 dark:text-amber-300"
                                        : "text-slate-700 dark:text-slate-300"
                                    }`}
                                  >
                                    {annualText}
                                  </span>
                                </div>
                              </div>

                              {cycle.purchaseTip && (
                                <p
                                  className={`text-[11px] px-2.5 py-1.5 rounded-xl border ${
                                    cycle.purchaseTip.tone === "ideal"
                                      ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-200"
                                      : cycle.purchaseTip.tone === "wait"
                                      ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-200"
                                      : "bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/25 text-sky-800 dark:text-sky-200"
                                  }`}
                                >
                                  {cycle.purchaseTip.text}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* SOFIPO Yield Growth Summary */}
                  {summary.yieldSummary && summary.yieldSummary.annualMxnCents > 0 && (
                    <div className="rounded-3xl bg-gradient-to-r from-emerald-500/10 via-white to-white dark:from-emerald-500/10 dark:via-slate-900/90 dark:to-slate-900/90 border border-emerald-500/25 shadow-sm dark:shadow-none p-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <h3 className="font-semibold text-slate-900 dark:text-white">
                            Crecimiento de Ahorro / SOFIPOs
                          </h3>
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Capital generando rendimiento:{" "}
                          <strong className="text-slate-800 dark:text-slate-200 font-mono">
                            {formatMoney(
                              summary.yieldSummary.totalPrincipalMxnCents,
                              "MXN",
                              privacyMode,
                              privacyDigits
                            )}
                          </strong>
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Diario</p>
                          <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                            +
                            {formatMoney(
                              summary.yieldSummary.dailyMxnCents,
                              "MXN",
                              privacyMode,
                              privacyDigits
                            )}
                            /día
                          </p>
                        </div>
                        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Mensual</p>
                          <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                            +
                            {formatMoney(
                              summary.yieldSummary.monthlyMxnCents,
                              "MXN",
                              privacyMode,
                              privacyDigits
                            )}
                            /mes
                          </p>
                        </div>
                        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">Anual</p>
                          <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                            +
                            {formatMoney(
                              summary.yieldSummary.annualMxnCents,
                              "MXN",
                              privacyMode,
                              privacyDigits
                            )}
                            /año
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Divisas y Cripto vs MXN */}
                  {(() => {
                    const fxAccounts = accounts.filter(
                      (a) => a.is_archived === 0 && a.currency.toUpperCase() !== "MXN"
                    );
                    if (fxAccounts.length === 0) return null;

                    let totalCurrentMxn = 0;
                    let totalCostMxn = 0;
                    let basisCount = 0;
                    const items = fxAccounts.map((acc) => {
                      const perf = computeFxPerformance(acc);
                      totalCurrentMxn += perf.currentMxnCents;
                      if (acc.purchase_exchange_rate > 0) {
                        totalCostMxn += perf.costMxnCents;
                        basisCount++;
                      } else {
                        totalCostMxn += perf.currentMxnCents;
                      }
                      return { acc, perf };
                    });
                    const totalPnlMxn = totalCurrentMxn - totalCostMxn;
                    const totalPnlPct =
                      totalCostMxn > 0 && basisCount > 0
                        ? (totalPnlMxn / totalCostMxn) * 100
                        : 0;

                    return (
                      <div className="rounded-3xl bg-gradient-to-r from-sky-500/10 via-white to-white dark:from-sky-500/10 dark:via-slate-900/90 dark:to-slate-900/90 border border-sky-500/25 shadow-sm dark:shadow-none p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Coins className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                            <div>
                              <h3 className="font-semibold text-slate-900 dark:text-white">
                                Divisas y Cripto vs MXN
                              </h3>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Actualización automática cada 24 h · Comparado contra tu fecha de compra
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {basisCount > 0 && (
                              <span
                                className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold ${
                                  totalPnlMxn >= 0
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                }`}
                              >
                                {totalPnlMxn >= 0 ? "+" : ""}
                                {formatMoney(totalPnlMxn, "MXN", privacyMode, privacyDigits)} (
                                {totalPnlPct >= 0 ? "+" : ""}
                                {totalPnlPct.toFixed(2)}%)
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={handleRefreshFx}
                              disabled={fxRefreshing}
                              className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${fxRefreshing ? "animate-spin" : ""}`}
                              />
                              Actualizar precios
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {items.map(({ acc, perf }) => {
                            const hasBasis = acc.purchase_exchange_rate > 0;
                            const isUp = perf.pnlMxnCents >= 0;
                            return (
                              <div
                                key={acc.id}
                                className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {acc.name}{" "}
                                      <span className="text-xs font-mono text-sky-600 dark:text-sky-400">
                                        ({acc.currency})
                                      </span>
                                    </p>
                                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                      {formatMoney(
                                        acc.balance_cents,
                                        acc.currency,
                                        privacyMode,
                                        privacyDigits
                                      )}{" "}
                                      ≈{" "}
                                      <strong className="text-slate-800 dark:text-slate-200">
                                        {formatMoney(
                                          perf.currentMxnCents,
                                          "MXN",
                                          privacyMode,
                                          privacyDigits
                                        )}
                                      </strong>{" "}
                                      (Hoy: ${acc.exchange_rate})
                                    </p>
                                  </div>
                                  {hasBasis && (
                                    <span
                                      className={`text-xs font-mono font-bold whitespace-nowrap ${
                                        isUp
                                          ? "text-emerald-600 dark:text-emerald-400"
                                          : "text-rose-600 dark:text-rose-400"
                                      }`}
                                    >
                                      {isUp ? "+" : ""}
                                      {formatMoney(
                                        perf.pnlMxnCents,
                                        "MXN",
                                        privacyMode,
                                        privacyDigits
                                      )}
                                    </span>
                                  )}
                                </div>

                                {hasBasis ? (
                                  <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap text-[11px]">
                                    <span className="text-slate-500 dark:text-slate-400">
                                      Entrada{acc.acquired_date ? ` (${formatDateEs(acc.acquired_date)})` : ""}:{" "}
                                      <strong className="font-mono">
                                        ${acc.purchase_exchange_rate.toFixed(2)}
                                      </strong>{" "}
                                      ·{" "}
                                      <span
                                        className={
                                          perf.diffPerUnit >= 0
                                            ? "text-emerald-600 dark:text-emerald-400"
                                            : "text-rose-600 dark:text-rose-400"
                                        }
                                      >
                                        {perf.diffPerUnit >= 0 ? "+" : ""}$
                                        {perf.diffPerUnit.toFixed(2)}/{acc.currency} (
                                        {perf.pnlPct >= 0 ? "+" : ""}
                                        {perf.pnlPct.toFixed(2)}%)
                                      </span>
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                        perf.signal === "sell"
                                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                          : perf.signal === "buy_dip"
                                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                          : "bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                      }`}
                                    >
                                      {perf.signalLabel}
                                    </span>
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-slate-400">
                                    Edita esta cuenta en <strong>Cuentas</strong> para indicar la fecha
                                    y TC del día que la obtuviste.
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* GBM+ / Inversiones y Dividendos Summary */}
                  {investmentSummary &&
                    (investmentCount > 0 || investmentSummary.allTimeDividendsMxnCents > 0) && (
                      <div className="rounded-3xl bg-gradient-to-r from-indigo-500/10 via-white to-white dark:from-indigo-500/10 dark:via-slate-900/90 dark:to-slate-900/90 border border-indigo-500/25 shadow-sm dark:shadow-none p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                            <div>
                              <h3 className="font-semibold text-slate-900 dark:text-white">
                                Inversiones y Dividendos (GBM+)
                              </h3>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {investmentCount} emisora(s) en portafolio
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setTab("accounts")}
                            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline self-start sm:self-center cursor-pointer"
                          >
                            Ver portafolio y dividendos →
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2.5">
                          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Portafolio
                            </p>
                            <p className="text-sm sm:text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                              {formatMoney(
                                investmentSummary.totalCurrentMxnCents,
                                "MXN",
                                privacyMode,
                                privacyDigits
                              )}
                            </p>
                          </div>
                          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Plusvalía
                            </p>
                            <p
                              className={`text-sm sm:text-base font-bold font-mono mt-0.5 ${
                                investmentSummary.totalPnlMxnCents >= 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {investmentSummary.totalPnlMxnCents >= 0 ? "+" : ""}
                              {investmentSummary.totalPnlPct.toFixed(2)}%
                            </p>
                          </div>
                          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Divid. año
                            </p>
                            <p className="text-sm sm:text-base font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                              +
                              {formatMoney(
                                investmentSummary.yearDividendsMxnCents,
                                "MXN",
                                privacyMode,
                                privacyDigits
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                  {/* Active MSI Tracker */}
                  {dashboard.activeMsi && dashboard.activeMsi.length > 0 && (
                    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-indigo-200 dark:border-indigo-500/25 shadow-sm dark:shadow-none p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <h3 className="font-semibold text-slate-900 dark:text-white">
                            Compras a MSI activas
                          </h3>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                          <span>
                            Mensual:{" "}
                            <strong className="text-indigo-600 dark:text-indigo-300 font-mono">
                              {formatMoney(summary.monthMsiCents, "MXN", privacyMode, privacyDigits)}
                            </strong>
                          </span>
                          <span>
                            Pendiente total:{" "}
                            <strong className="text-slate-900 dark:text-white font-mono">
                              {formatMoney(
                                summary.activeMsiRemainingCents,
                                "MXN",
                                privacyMode,
                                privacyDigits
                              )}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {dashboard.activeMsi.map((tx) => {
                          const monthlyCents = Math.round(
                            tx.amount_cents / tx.installments_total
                          );
                          const remainingCount = Math.max(
                            0,
                            tx.installments_total - tx.installments_current + 1
                          );
                          const remainingCents = Math.round(
                            (tx.amount_cents * remainingCount) / tx.installments_total
                          );
                          const progressPct = Math.round(
                            (tx.installments_current / tx.installments_total) * 100
                          );
                          const isLast = tx.installments_current >= tx.installments_total;
                          const curr = tx.account_currency || "MXN";

                          return (
                            <div
                              key={tx.id}
                              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {tx.account_card_image && (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={tx.account_card_image}
                                      alt={tx.account_name}
                                      className="w-9 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                        {tx.description}
                                      </p>
                                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold whitespace-nowrap">
                                        {tx.installments_current}/{tx.installments_total} MSI
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                      {tx.account_name} • Total:{" "}
                                      {formatMoney(tx.amount_cents, curr, privacyMode, privacyDigits)}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  onClick={() => handleMsiAction(tx)}
                                  disabled={updatingMsiId === tx.id}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                >
                                  {updatingMsiId === tx.id
                                    ? "..."
                                    : isLast
                                    ? "Liquidar"
                                    : "+1 mes"}
                                </button>
                              </div>

                              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-indigo-500 dark:bg-indigo-400 transition-all"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>

                              <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                                <span>
                                  Mensualidad:{" "}
                                  <strong className="text-slate-800 dark:text-slate-200 font-mono">
                                    {formatMoney(monthlyCents, curr, privacyMode, privacyDigits)}
                                  </strong>
                                </span>
                                <span>
                                  Restante:{" "}
                                  <strong className="text-indigo-600 dark:text-indigo-300 font-mono">
                                    {formatMoney(remainingCents, curr, privacyMode, privacyDigits)}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Category Breakdown + Recent Transactions */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
                      <h3 className="font-semibold text-slate-900 dark:text-white">
                        Gastos por categoría
                      </h3>
                      {dashboard.categoryBreakdown.length === 0 ? (
                        <p className="text-sm text-slate-500 py-6 text-center">
                          Sin gastos propios registrados en este mes.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {dashboard.categoryBreakdown.map((cat) => {
                            const pct = Math.round((cat.total_cents / maxCatCents) * 100);
                            return (
                              <div key={cat.name} className="space-y-1">
                                <div className="flex justify-between text-xs">
                                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                                    {cat.name}
                                  </span>
                                  <span className="text-slate-800 dark:text-slate-200 font-mono">
                                    {formatMoney(cat.total_cents, "MXN", privacyMode, privacyDigits)}
                                  </span>
                                </div>
                                <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${pct}%`,
                                      backgroundColor: cat.color,
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-semibold text-slate-900 dark:text-white">
                          Últimos movimientos
                        </h3>
                        <button
                          onClick={() => setTab("transactions")}
                          className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Ver todos
                        </button>
                      </div>

                      {dashboard.recentTransactions.length === 0 ? (
                        <p className="text-sm text-slate-500 py-6 text-center">
                          Aún no hay movimientos registrados.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                          {dashboard.recentTransactions.slice(0, 6).map((tx) => {
                            const curr = tx.account_currency || "MXN";
                            const fx = tx.account_exchange_rate || 1;
                            return (
                              <div
                                key={tx.id}
                                className="py-3 flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {tx.account_card_image && (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={tx.account_card_image}
                                      alt={tx.account_name}
                                      className="w-9 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                        {tx.description}
                                      </p>
                                      {tx.installments_total > 1 && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                                          {tx.msi_active === 0
                                            ? "MSI Liquidado"
                                            : `${tx.installments_current}/${tx.installments_total} MSI`}
                                        </span>
                                      )}
                                      {renderReimbBadge(tx)}
                                      {tx.balance_delta_cents === 0 && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                                          Solo historial
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                      {formatDateEs(tx.date)} • {tx.account_name}
                                      {tx.to_account_name
                                        ? ` → ${tx.to_account_name}`
                                        : tx.external_person_name
                                        ? ` → ${tx.external_person_name}${(() => {
                                            const extRef = formatExternalRefLabel({
                                              clabeRef: tx.external_clabe_ref,
                                              cardRef: tx.external_card_ref,
                                              refType: tx.external_ref_type,
                                              last3: tx.external_last3,
                                            });
                                            const inner = [tx.external_bank_name, extRef]
                                              .filter(Boolean)
                                              .join(" • ");
                                            return inner ? ` (${inner})` : "";
                                          })()}`
                                        : ""}
                                      {tx.category_name ? ` • ${tx.category_name}` : ""}
                                    </p>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <span
                                    className={`text-sm font-semibold font-mono whitespace-nowrap block ${
                                      tx.type === "income"
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : tx.type === "expense"
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-sky-600 dark:text-sky-400"
                                    }`}
                                  >
                                    {tx.type === "income"
                                      ? "+"
                                      : tx.type === "expense"
                                      ? "-"
                                      : ""}
                                    {formatMoney(tx.amount_cents, curr, privacyMode, privacyDigits)}
                                  </span>
                                  {curr !== "MXN" && (
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                      ≈{" "}
                                      {formatMoney(
                                        Math.round(tx.amount_cents * fx),
                                        "MXN",
                                        privacyMode,
                                        privacyDigits
                                      )}{" "}
                                      MXN
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === "transactions" && (
                <div className="space-y-4 min-w-0">
                  <div className="flex flex-col md:flex-row gap-2.5 sm:gap-3">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar por descripción, comercio, persona o nota..."
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 md:flex gap-2.5 sm:gap-3 shrink-0">
                      <select
                        value={filterType}
                        onChange={(e) => setFilterType(e.target.value)}
                        className="w-full md:w-auto min-w-0 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                      >
                        <option value="">Todos los tipos</option>
                        <option value="expense">Gastos</option>
                        <option value="income">Ingresos</option>
                        <option value="card_payment">Pagos TDC</option>
                        <option value="transfer">Traspasos</option>
                      </select>
                      <select
                        value={filterReimbursable}
                        onChange={(e) => setFilterReimbursable(e.target.value)}
                        className="w-full md:w-auto min-w-0 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                      >
                        <option value="">Propios y por fuera</option>
                        <option value="own">Solo propios</option>
                        <option value="third_party">Por fuera / Terceros</option>
                        <option value="pending">Pendientes por cobrar</option>
                      </select>
                      <button
                        onClick={() => openNewTx("expense")}
                        className="hidden md:inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" /> Nuevo
                      </button>
                    </div>
                  </div>

                  <div className="rounded-3xl overflow-hidden bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none divide-y divide-slate-200 dark:divide-slate-800/70">
                    {transactions.length === 0 ? (
                      <p className="p-8 text-center text-sm text-slate-500">
                        No hay movimientos que coincidan con el filtro.
                      </p>
                    ) : (
                      transactions.map((tx) => {
                        const curr = tx.account_currency || "MXN";
                        const fx = tx.account_exchange_rate || 1;
                        const isLastMsi = tx.installments_current >= tx.installments_total;
                        const isCollecting = collectingTxId === tx.id;

                        return (
                          <div
                            key={tx.id}
                            className="p-3.5 sm:p-4 space-y-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition min-w-0"
                          >
                            <div className="flex items-center justify-between gap-2 sm:gap-3 min-w-0">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {tx.account_card_image && (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={tx.account_card_image}
                                    alt={tx.account_name}
                                    className="w-9 sm:w-10 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
                                    <p className="font-medium text-slate-900 dark:text-white text-sm truncate max-w-full">
                                      {tx.description}
                                    </p>
                                    {tx.installments_total > 1 && (
                                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                                        {tx.msi_active === 0
                                          ? "MSI Liquidado"
                                          : `${tx.installments_current}/${tx.installments_total} MSI`}
                                      </span>
                                    )}
                                    {tx.installments_total > 1 && tx.msi_active === 1 && (
                                      <button
                                        onClick={() => handleMsiAction(tx)}
                                        disabled={updatingMsiId === tx.id}
                                        className="px-2 py-0.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                                      >
                                        {updatingMsiId === tx.id
                                          ? "..."
                                          : isLastMsi
                                          ? "Liquidar"
                                          : "+1 mes"}
                                      </button>
                                    )}
                                    {renderReimbBadge(tx)}
                                    {tx.balance_delta_cents === 0 && (
                                      <span className="px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                                        Solo historial
                                      </span>
                                    )}
                                    {tx.type === "expense" &&
                                      tx.is_reimbursable === 1 &&
                                      tx.reimbursement_status === "pending" && (
                                        <button
                                          onClick={() => startCollect(tx.id)}
                                          className="px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 text-[10px] font-semibold cursor-pointer"
                                        >
                                          {isCollecting ? "Cancelar" : "Cobrar"}
                                        </button>
                                      )}
                                  </div>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                    {formatDateEs(tx.date)} • {tx.account_name}
                                    {tx.to_account_name
                                      ? ` → ${tx.to_account_name}`
                                      : tx.external_person_name
                                      ? ` → ${tx.external_person_name}${(() => {
                                          const extRef = formatExternalRefLabel({
                                            clabeRef: tx.external_clabe_ref,
                                            cardRef: tx.external_card_ref,
                                            refType: tx.external_ref_type,
                                            last3: tx.external_last3,
                                          });
                                          const inner = [tx.external_bank_name, extRef]
                                            .filter(Boolean)
                                            .join(" • ");
                                          return inner ? ` (${inner})` : "";
                                        })()}`
                                      : ""}
                                    {tx.category_name ? ` • ${tx.category_name}` : ""}
                                    {tx.merchant ? ` • ${tx.merchant}` : ""}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                                <div className="text-right">
                                  <span
                                    className={`text-sm font-semibold font-mono whitespace-nowrap block ${
                                      tx.type === "income"
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : tx.type === "expense"
                                        ? "text-rose-600 dark:text-rose-400"
                                        : "text-sky-600 dark:text-sky-400"
                                    }`}
                                  >
                                    {tx.type === "income"
                                      ? "+"
                                      : tx.type === "expense"
                                      ? "-"
                                      : ""}
                                    {formatMoney(tx.amount_cents, curr, privacyMode, privacyDigits)}
                                  </span>
                                  {curr !== "MXN" && (
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                      ≈{" "}
                                      {formatMoney(
                                        Math.round(tx.amount_cents * fx),
                                        "MXN",
                                        privacyMode,
                                        privacyDigits
                                      )}{" "}
                                      MXN
                                    </span>
                                  )}
                                </div>
                                <button
                                  onClick={() => handleDeleteTx(tx.id)}
                                  className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition"
                                  title="Eliminar"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {isCollecting && (
                              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                                <div className="flex-1">
                                  <AccountSelect
                                    accounts={nonCreditAccounts}
                                    value={collectDestAccountId}
                                    onChange={setCollectDestAccountId}
                                    emptyOptionLabel="Solo marcar pagado (sin mover saldo)"
                                    compact
                                  />
                                </div>
                                <button
                                  onClick={() => confirmCollect(tx.id)}
                                  disabled={collectingLoading}
                                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {collectingLoading ? "Guardando..." : "Confirmar cobro"}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {tab === "accounts" && (
                <AccountsTab
                  accounts={accounts}
                  externalAccounts={externalAccounts}
                  totpEnabled={user.totpEnabled}
                  onRefresh={loadData}
                />
              )}

              {tab === "settings" && (
                <SettingsTab
                  accounts={accounts}
                  categories={categories}
                  initialImportAccountId={importAccountId}
                  onRefresh={loadData}
                  onOpenSecurity={() => setTab("security")}
                />
              )}

              {tab === "security" && (
                <SecurityTab
                  username={user.username}
                  initialTotpEnabled={user.totpEnabled}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800/80 pb-safe px-1 pt-1.5 grid grid-cols-5 items-center">
        {navItems.slice(0, 2).map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`w-full flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl text-[11px] font-medium ${
              tab === item.key
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {item.icon}
            <span className="truncate max-w-full">{item.label}</span>
          </button>
        ))}

        <div className="flex justify-center">
          <button
            onClick={() => openNewTx("expense")}
            className="-mt-6 w-14 h-14 rounded-full bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 flex items-center justify-center"
            aria-label="Nuevo movimiento"
          >
            <Plus className="w-7 h-7" />
          </button>
        </div>

        {navItems.slice(2, 4).map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`w-full flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-xl text-[11px] font-medium ${
              tab === item.key || (item.key === "settings" && tab === "security")
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {item.icon}
            <span className="truncate max-w-full">{item.label}</span>
          </button>
        ))}
      </nav>

      {showTxModal && (
        <TransactionModal
          accounts={accounts}
          externalAccounts={externalAccounts}
          categories={categories}
          defaultType={defaultTxType}
          defaultToAccountId={defaultToAccountId}
          onClose={() => setShowTxModal(false)}
          onSaved={loadData}
          onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
          onExternalAccountCreated={(ext) =>
            setExternalAccounts((prev) => [...prev, ext])
          }
        />
      )}
    </div>
  );
}
