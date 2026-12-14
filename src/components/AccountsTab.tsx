"use client";

import { useState } from "react";
import {
  CreditCard,
  Landmark,
  Wallet,
  PiggyBank,
  TrendingUp,
  Coins,
  Plus,
  Pencil,
  Trash2,
  X,
  Loader2,
  RefreshCw,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
} from "lucide-react";
import { Account, AccountRole, AccountType } from "@/types/finance";
import { calculateYieldCents, formatMoney, MONTH_NAMES_ES } from "@/lib/format";

interface AccountsTabProps {
  accounts: Account[];
  onRefresh: () => void;
}

const TYPE_LABELS: Record<AccountType, string> = {
  debit: "Tarjeta de Débito",
  credit: "Tarjeta de Crédito",
  cash: "Efectivo / Divisas",
  savings: "Ahorro / SOFIPO",
  investment: "Inversión",
  crypto: "Cripto",
};

const ROLE_LABELS: Record<AccountRole, string> = {
  general: "Uso general",
  main: "Principal",
  bridge: "Puente TDC",
  yield: "SOFIPO",
};

const PRESET_CURRENCIES = ["MXN", "USD", "EUR", "CAD", "GBP", "JPY", "CHF", "USDT", "BTC", "ETH"];
const COLORS = ["#10b981", "#3b82f6", "#8b5cf6", "#f97316", "#ec4899", "#06b6d4", "#eab308"];

export default function AccountsTab({ accounts, onRefresh }: AccountsTabProps) {
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("debit");
  const [accountRole, setAccountRole] = useState<AccountRole>("general");
  const [institution, setInstitution] = useState("");
  const [last4, setLast4] = useState("");
  const [currencyChoice, setCurrencyChoice] = useState("MXN");
  const [customCurrency, setCustomCurrency] = useState("");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [annualRate, setAnnualRate] = useState("");
  const [minBalance, setMinBalance] = useState("");
  const [balance, setBalance] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [cutoffDay, setCutoffDay] = useState("");
  const [paymentDay, setPaymentDay] = useState("");
  const [annualFee, setAnnualFee] = useState("");
  const [annualFeeMonth, setAnnualFeeMonth] = useState("");
  const [color, setColor] = useState("#10b981");
  const [loading, setLoading] = useState(false);
  const [fxLoading, setFxLoading] = useState(false);
  const [aboningId, setAboningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const effectiveCurrency =
    currencyChoice === "OTHER"
      ? customCurrency.trim().toUpperCase().slice(0, 6) || "USD"
      : currencyChoice;

  function openCreateModal() {
    setEditingId(null);
    setName("");
    setType("debit");
    setAccountRole("general");
    setInstitution("");
    setLast4("");
    setCurrencyChoice("MXN");
    setCustomCurrency("");
    setExchangeRate("1");
    setAnnualRate("");
    setMinBalance("");
    setBalance("");
    setCreditLimit("");
    setCutoffDay("");
    setPaymentDay("");
    setAnnualFee("");
    setAnnualFeeMonth("");
    setColor("#10b981");
    setError(null);
    setShowModal(true);
  }

  function openEditModal(acc: Account) {
    setEditingId(acc.id);
    setName(acc.name);
    setType(acc.type);
    setAccountRole(acc.account_role || "general");
    setInstitution(acc.institution || "");
    setLast4(acc.last4 || "");
    if (PRESET_CURRENCIES.includes(acc.currency)) {
      setCurrencyChoice(acc.currency);
      setCustomCurrency("");
    } else {
      setCurrencyChoice("OTHER");
      setCustomCurrency(acc.currency);
    }
    setExchangeRate(String(acc.exchange_rate || 1));
    setAnnualRate(acc.annual_rate > 0 ? String(acc.annual_rate) : "");
    setMinBalance(acc.min_balance_cents > 0 ? (acc.min_balance_cents / 100).toFixed(2) : "");
    setBalance((acc.balance_cents / 100).toFixed(2));
    setCreditLimit(
      acc.credit_limit_cents > 0 ? (acc.credit_limit_cents / 100).toFixed(2) : ""
    );
    setCutoffDay(acc.cutoff_day ? String(acc.cutoff_day) : "");
    setPaymentDay(acc.payment_day ? String(acc.payment_day) : "");
    setAnnualFee(acc.annual_fee_cents > 0 ? (acc.annual_fee_cents / 100).toFixed(2) : "");
    setAnnualFeeMonth(
      acc.annual_fee_month !== null && acc.annual_fee_month !== undefined
        ? String(acc.annual_fee_month)
        : ""
    );
    setColor(acc.color || "#10b981");
    setError(null);
    setShowModal(true);
  }

  async function fetchFxRate() {
    if (effectiveCurrency === "MXN") {
      setExchangeRate("1");
      return;
    }
    setFxLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/fx?currency=${encodeURIComponent(effectiveCurrency)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo obtener el tipo de cambio automático.");
      } else {
        setExchangeRate(String(data.rateToMxn));
      }
    } catch {
      setError("Error consultando tipo de cambio.");
    } finally {
      setFxLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload = {
        name,
        type,
        accountRole: type === "credit" ? "general" : accountRole,
        institution,
        last4,
        currency: effectiveCurrency,
        exchangeRate: effectiveCurrency === "MXN" ? 1 : Number(exchangeRate) || 1,
        annualRate:
          type === "savings" || type === "investment" || type === "debit"
            ? Number(annualRate) || 0
            : 0,
        minBalance: type !== "credit" && minBalance ? Number(minBalance) || 0 : 0,
        balance: balance === "" ? 0 : Number(balance),
        creditLimit: type === "credit" ? Number(creditLimit) || 0 : 0,
        cutoffDay: type === "credit" && cutoffDay ? Number(cutoffDay) : null,
        paymentDay: type === "credit" && paymentDay ? Number(paymentDay) : null,
        annualFee: type === "credit" && annualFee ? Number(annualFee) || 0 : 0,
        annualFeeMonth:
          type === "credit" && annualFeeMonth !== "" ? Number(annualFeeMonth) : null,
        color,
      };

      const url = editingId ? `/api/accounts/${editingId}` : "/api/accounts";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error al guardar cuenta");
        setLoading(false);
        return;
      }
      setShowModal(false);
      setLoading(false);
      onRefresh();
    } catch {
      setError("Error de conexión.");
      setLoading(false);
    }
  }

  async function handleDelete(id: number, accName: string) {
    if (!confirm(`¿Eliminar o archivar "${accName}"?`)) return;
    await fetch(`/api/accounts/${id}`, { method: "DELETE" });
    onRefresh();
  }

  async function handleAbonarDia(acc: Account, dailyCents: number) {
    if (dailyCents < 1) return;
    setAboningId(acc.id);
    try {
      await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "income",
          amount: (dailyCents / 100).toFixed(2),
          accountId: acc.id,
          description: `Rendimiento diario ${acc.name}`,
        }),
      });
      onRefresh();
    } finally {
      setAboningId(null);
    }
  }

  function renderIcon(t: AccountType) {
    switch (t) {
      case "credit":
        return <CreditCard className="w-5 h-5" />;
      case "debit":
        return <Landmark className="w-5 h-5" />;
      case "cash":
        return <Wallet className="w-5 h-5" />;
      case "savings":
        return <PiggyBank className="w-5 h-5" />;
      case "investment":
        return <TrendingUp className="w-5 h-5" />;
      case "crypto":
        return <Coins className="w-5 h-5" />;
    }
  }

  function formatAnnualFeeLabel(acc: Account): string {
    if (!acc.annual_fee_cents || acc.annual_fee_cents <= 0) return "Sin anualidad";
    const feeStr = formatMoney(acc.annual_fee_cents, acc.currency);
    if (acc.annual_fee_month === 0) return `Anualidad: ${feeStr} (mensual)`;
    if (
      acc.annual_fee_month !== null &&
      acc.annual_fee_month >= 1 &&
      acc.annual_fee_month <= 12
    ) {
      return `Anualidad: ${feeStr} (${MONTH_NAMES_ES[acc.annual_fee_month - 1]})`;
    }
    return `Anualidad: ${feeStr}`;
  }

  const previewBalanceCents = Math.round((Number(balance) || 0) * 100);
  const previewYield = calculateYieldCents(previewBalanceCents, Number(annualRate) || 0);
  const previewMxnCents = Math.round(previewBalanceCents * (Number(exchangeRate) || 1));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Cuentas y Tarjetas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Débito, crédito, SOFIPOs, cripto y divisas en efectivo
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Agregar
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="p-8 text-center rounded-3xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none">
          <CreditCard className="w-10 h-10 text-slate-400 dark:text-slate-500 mx-auto mb-3" />
          <p className="text-slate-700 dark:text-slate-300 font-medium">
            Aún no tienes cuentas registradas
          </p>
          <p className="text-slate-500 text-sm mt-1 mb-4">
            Agrega tus tarjetas de débito, crédito, SOFIPOs, cripto o divisas en efectivo.
          </p>
          <button
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            Agregar primera cuenta
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {accounts.map((acc) => {
            const isCredit = acc.type === "credit";
            const utilization =
              isCredit && acc.credit_limit_cents > 0
                ? Math.min(100, Math.round((acc.balance_cents / acc.credit_limit_cents) * 100))
                : 0;
            const accYield =
              !isCredit && acc.annual_rate > 0
                ? calculateYieldCents(acc.balance_cents, acc.annual_rate)
                : null;
            const mxnEquivCents = Math.round(acc.balance_cents * (acc.exchange_rate || 1));

            return (
              <div
                key={acc.id}
                className="relative overflow-hidden rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 flex flex-col justify-between gap-4"
              >
                <div
                  className="absolute top-0 left-0 right-0 h-1"
                  style={{ backgroundColor: acc.color }}
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center"
                      style={{ backgroundColor: `${acc.color}25`, color: acc.color }}
                    >
                      {renderIcon(acc.type)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-slate-900 dark:text-white leading-tight">
                          {acc.name}
                          {acc.last4 && (
                            <span className="text-slate-500 dark:text-slate-400 font-mono text-xs ml-1.5">
                              ••{acc.last4}
                            </span>
                          )}
                        </h3>
                        {!isCredit && acc.account_role && acc.account_role !== "general" && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold">
                            {ROLE_LABELS[acc.account_role]}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {TYPE_LABELS[acc.type]}
                        {acc.institution ? ` • ${acc.institution}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(acc)}
                      className="p-2 rounded-xl text-slate-400 dark:text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-500/10 transition cursor-pointer"
                      title="Editar cuenta"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(acc.id, acc.name)}
                      className="p-2 rounded-xl text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      title="Eliminar o archivar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">
                    {isCredit ? "Deuda actual" : "Saldo disponible"}
                  </p>
                  <p
                    className={`text-2xl font-bold tracking-tight ${
                      isCredit && acc.balance_cents > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-slate-900 dark:text-white"
                    }`}
                  >
                    {formatMoney(acc.balance_cents, acc.currency)}
                  </p>

                  {acc.currency !== "MXN" && (
                    <p className="text-xs text-sky-600 dark:text-sky-400/90 mt-1 font-mono">
                      ≈ {formatMoney(mxnEquivCents, "MXN")} MXN (TC: {acc.exchange_rate})
                    </p>
                  )}

                  {!isCredit && acc.min_balance_cents > 0 && (
                    <div className="mt-2.5">
                      {acc.balance_cents < acc.min_balance_cents ? (
                        <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Faltan{" "}
                          {formatMoney(acc.min_balance_cents - acc.balance_cents, acc.currency)}{" "}
                          para el mínimo ({formatMoney(acc.min_balance_cents, acc.currency)})
                        </p>
                      ) : acc.annual_rate === 0 && acc.balance_cents > acc.min_balance_cents ? (
                        <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 text-[11px] font-medium">
                          <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                          Excedente sin rendimiento:{" "}
                          {formatMoney(acc.balance_cents - acc.min_balance_cents, acc.currency)}{" "}
                          (mínimo {formatMoney(acc.min_balance_cents, acc.currency)})
                        </p>
                      ) : (
                        <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Cumple mínimo ({formatMoney(acc.min_balance_cents, acc.currency)})
                        </p>
                      )}
                    </div>
                  )}

                  {accYield && (
                    <div className="mt-3 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <Sparkles className="w-3.5 h-3.5" /> {acc.annual_rate}% Anual
                        </span>
                        {accYield.dailyCents >= 1 && (
                          <button
                            onClick={() => handleAbonarDia(acc, accYield.dailyCents)}
                            disabled={aboningId === acc.id}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            {aboningId === acc.id ? "Abonando..." : "+ Abonar día"}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Diario</p>
                          <p className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                            +{formatMoney(accYield.dailyCents, acc.currency)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Mensual</p>
                          <p className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                            +{formatMoney(accYield.monthlyCents, acc.currency)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Anual</p>
                          <p className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                            +{formatMoney(accYield.annualCents, acc.currency)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {isCredit && (
                    <div className="mt-3 space-y-1.5">
                      {acc.credit_limit_cents > 0 && (
                        <>
                          <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                            <span>Uso: {utilization}%</span>
                            <span>
                              Disponible:{" "}
                              {formatMoney(
                                Math.max(0, acc.credit_limit_cents - acc.balance_cents),
                                acc.currency
                              )}
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                utilization > 75
                                  ? "bg-rose-500"
                                  : utilization > 40
                                  ? "bg-amber-400"
                                  : "bg-emerald-500"
                              }`}
                              style={{ width: `${utilization}%` }}
                            />
                          </div>
                        </>
                      )}
                      {(acc.cutoff_day || acc.payment_day) && (
                        <p className="text-[11px] text-slate-700 dark:text-slate-300 pt-1">
                          {acc.cutoff_day ? `Corte: día ${acc.cutoff_day}` : ""}
                          {acc.cutoff_day && acc.payment_day ? " • " : ""}
                          {acc.payment_day ? `Pago límite: día ${acc.payment_day}` : ""}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatAnnualFeeLabel(acc)}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingId ? "Editar cuenta o tarjeta" : "Nueva cuenta o tarjeta"}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mb-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-sm">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Tipo
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as AccountType)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="debit">Tarjeta de Débito</option>
                    <option value="credit">Tarjeta de Crédito</option>
                    <option value="savings">Ahorro / SOFIPO</option>
                    <option value="cash">Efectivo / Divisas</option>
                    <option value="investment">Inversión</option>
                    <option value="crypto">Cripto</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Moneda / Divisa
                  </label>
                  <select
                    value={currencyChoice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCurrencyChoice(val);
                      if (val === "MXN") setExchangeRate("1");
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  >
                    {PRESET_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="OTHER">Otra divisa / ticker...</option>
                  </select>
                </div>
              </div>

              {currencyChoice === "OTHER" && (
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Código de divisa o cripto (3-6 caracteres)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={customCurrency}
                    onChange={(e) => setCustomCurrency(e.target.value.toUpperCase())}
                    placeholder="Ej. SOL, BRL, AUD"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white uppercase font-mono"
                  />
                </div>
              )}

              {effectiveCurrency !== "MXN" && (
                <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 space-y-2">
                  <label className="block text-xs text-sky-700 dark:text-sky-300 font-medium">
                    Tipo de cambio a MXN (1 {effectiveCurrency} = ? MXN)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      inputMode="decimal"
                      required
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(e.target.value)}
                      placeholder="20.15"
                      className="flex-1 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={fetchFxRate}
                      disabled={fxLoading}
                      className="px-3 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${fxLoading ? "animate-spin" : ""}`} />
                      Obtener TC
                    </button>
                  </div>
                  {previewBalanceCents > 0 && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Equivalente aproximado:{" "}
                      <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">
                        {formatMoney(previewMxnCents, "MXN")} MXN
                      </span>
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Nombre
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Banamex MiCuenta, Banorte Platinum, Openbank Apartado..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Banco / Institución
                  </label>
                  <input
                    type="text"
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="Ej. Banamex, Banorte, Openbank"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Últimos 4 dígitos
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={last4}
                    onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))}
                    placeholder="1234"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {type === "credit" ? "Deuda actual" : "Saldo"} ({effectiveCurrency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              {type !== "credit" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Uso de la cuenta
                    </label>
                    <select
                      value={accountRole}
                      onChange={(e) => setAccountRole(e.target.value as AccountRole)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                    >
                      <option value="general">Uso general</option>
                      <option value="main">Cuenta principal / Nómina</option>
                      <option value="bridge">Puente (solo pagar TDC)</option>
                      <option value="yield">SOFIPO / Rendimiento</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Saldo mínimo (manejo cta)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      inputMode="decimal"
                      value={minBalance}
                      onChange={(e) => setMinBalance(e.target.value)}
                      placeholder="Ej. 4000 o 5000"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                    />
                  </div>
                </div>
              )}

              {(type === "savings" || type === "investment" || type === "debit") && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-2">
                  <label className="block text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                    % Rendimiento anual (GAT / Tasa SOFIPO)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="200"
                    inputMode="decimal"
                    value={annualRate}
                    onChange={(e) => setAnnualRate(e.target.value)}
                    placeholder="Ej. 13.54"
                    className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                  />
                  {previewYield.annualCents > 0 && (
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Diario</span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                          +{formatMoney(previewYield.dailyCents, effectiveCurrency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Mensual</span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                          +{formatMoney(previewYield.monthlyCents, effectiveCurrency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Anual</span>
                        <span className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                          +{formatMoney(previewYield.annualCents, effectiveCurrency)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {type === "credit" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Límite crédito
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        value={creditLimit}
                        onChange={(e) => setCreditLimit(e.target.value)}
                        placeholder="63000"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Día corte
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={cutoffDay}
                        onChange={(e) => setCutoffDay(e.target.value)}
                        placeholder="4"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Día pago
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={paymentDay}
                        onChange={(e) => setPaymentDay(e.target.value)}
                        placeholder="24"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Anualidad ($)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        value={annualFee}
                        onChange={(e) => setAnnualFee(e.target.value)}
                        placeholder="0 (sin anualidad)"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                        Cobro de anualidad
                      </label>
                      <select
                        value={annualFeeMonth}
                        onChange={(e) => setAnnualFeeMonth(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                      >
                        <option value="">Sin anualidad</option>
                        <option value="0">Mensual diferida</option>
                        {MONTH_NAMES_ES.map((mName, idx) => (
                          <option key={mName} value={String(idx + 1)}>
                            {mName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                  Color
                </label>
                <div className="flex gap-2">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-8 h-8 rounded-full transition cursor-pointer ${
                        color === c
                          ? "ring-2 ring-slate-900 dark:ring-white ring-offset-2 ring-offset-white dark:ring-offset-slate-900"
                          : ""
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingId ? "Guardar cambios" : "Guardar cuenta"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
