"use client";

import { useCallback, useEffect, useState } from "react";
import {
  TrendingUp,
  Plus,
  RefreshCw,
  Trash2,
  Pencil,
  Coins,
  X,
  Loader2,
  Sparkles,
  Building2,
  Clock,
} from "lucide-react";
import {
  Account,
  InvestmentAssetType,
  InvestmentDividend,
  InvestmentPosition,
  InvestmentSummary,
} from "@/types/finance";
import { formatDateEs, formatMoney, getTodayIso } from "@/lib/format";
import { usePrivacyDigits, usePrivacyMode } from "@/lib/privacy";
import DatePickerEs from "./DatePickerEs";

interface InvestmentsSectionProps {
  accounts: Account[];
  onRefreshAccounts: () => void;
}

const ASSET_TYPE_LABELS: Record<InvestmentAssetType, string> = {
  etf: "ETF",
  stock: "Acción",
  fibra: "FIBRA",
  smart_cash: "Smart Cash",
  bond: "Bono / CETES",
  other: "Otro",
};

const METAL_UNIT_MAP: Record<string, string> = {
  "XAU-G": "g",
  "XAU-OZ": "oz",
  "XAG-G": "g",
  "XAG-OZ": "oz",
};

function isMetalCode(code: string): boolean {
  return Boolean(METAL_UNIT_MAP[code.trim().toUpperCase()]);
}

function getBmvStatus(): { bmvOpen: boolean; smartCashOpen: boolean; cdmxTime: string } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const weekday = parts.find((p) => p.type === "weekday")?.value || "Mon";
  const hour = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
  const totalMin = (hour === 24 ? 0 : hour) * 60 + minute;
  const isWeekday = !["Sat", "Sun"].includes(weekday);
  const bmvOpen = isWeekday && totalMin >= 7 * 60 + 30 && totalMin < 14 * 60;
  const smartCashOpen = isWeekday && totalMin >= 7 * 60 + 30 && totalMin < 13 * 60;
  const cdmxTime = `${String(hour === 24 ? 0 : hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return { bmvOpen, smartCashOpen, cdmxTime };
}

export default function InvestmentsSection({
  accounts,
  onRefreshAccounts,
}: InvestmentsSectionProps) {
  const privacyMode = usePrivacyMode();
  const privacyDigits = usePrivacyDigits();

  const [positions, setPositions] = useState<InvestmentPosition[]>([]);
  const [dividends, setDividends] = useState<InvestmentDividend[]>([]);
  const [summary, setSummary] = useState<InvestmentSummary | null>(null);
  const [usdToMxnRate, setUsdToMxnRate] = useState<number>(20);
  const [loading, setLoading] = useState(true);
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [creatingGbm, setCreatingGbm] = useState(false);
  const [bmvStatus, setBmvStatus] = useState<{
    bmvOpen: boolean;
    smartCashOpen: boolean;
    cdmxTime: string;
  } | null>(null);

  // Position modal
  const [showPosModal, setShowPosModal] = useState(false);
  const [editingPosId, setEditingPosId] = useState<number | null>(null);
  const [posAccountId, setPosAccountId] = useState("");
  const [ticker, setTicker] = useState("");
  const [posName, setPosName] = useState("");
  const [assetType, setAssetType] = useState<InvestmentAssetType>("etf");
  const [posCurrency, setPosCurrency] = useState("MXN");
  const [shares, setShares] = useState("");
  const [avgCost, setAvgCost] = useState("");
  const [totalCostInput, setTotalCostInput] = useState("");
  const [currentPrice, setCurrentPrice] = useState("");
  const [dividendYield, setDividendYield] = useState("");
  const [acquiredDate, setAcquiredDate] = useState("");
  const [syncBalance, setSyncBalance] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [posSaving, setPosSaving] = useState(false);
  const [posError, setPosError] = useState<string | null>(null);

  // Dividend modal
  const [showDivModal, setShowDivModal] = useState(false);
  const [divAccountId, setDivAccountId] = useState("");
  const [divPositionId, setDivPositionId] = useState("");
  const [divTicker, setDivTicker] = useState("");
  const [divGross, setDivGross] = useState("");
  const [divTax, setDivTax] = useState("");
  const [divCurrency, setDivCurrency] = useState("MXN");
  const [divPayDate, setDivPayDate] = useState(getTodayIso());
  const [divNotes, setDivNotes] = useState("");
  const [divRecordIncome, setDivRecordIncome] = useState(true);
  const [divSaving, setDivSaving] = useState(false);
  const [divError, setDivError] = useState<string | null>(null);

  const investmentAccounts = accounts.filter(
    (a) => a.is_archived === 0 && (a.type === "investment" || a.type === "savings")
  );
  const gbmOrInvAccounts = accounts.filter(
    (a) => a.is_archived === 0 && a.type === "investment"
  );

  const loadInvestments = useCallback(async () => {
    try {
      const res = await fetch("/api/investments", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setPositions(data.positions || []);
      setDividends(data.dividends || []);
      setSummary(data.summary || null);
      if (typeof data.usdToMxnRate === "number" && data.usdToMxnRate > 0) {
        setUsdToMxnRate(data.usdToMxnRate);
      }
      setBmvStatus(getBmvStatus());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvestments();
  }, [loadInvestments]);

  async function handleQuickCreateGbm() {
    setCreatingGbm(true);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "GBM+ Portafolio",
          type: "investment",
          institution: "GBM",
          currency: "MXN",
          balance: 0,
          annualRate: 0,
          color: "#141414",
        }),
      });
      if (res.ok) {
        onRefreshAccounts();
      }
    } finally {
      setCreatingGbm(false);
    }
  }

  function openNewPosition() {
    const defaultAcc = gbmOrInvAccounts[0] || investmentAccounts[0] || accounts[0];
    setEditingPosId(null);
    setPosAccountId(defaultAcc ? String(defaultAcc.id) : "");
    setTicker("");
    setPosName("");
    setAssetType("etf");
    setPosCurrency(defaultAcc?.currency || "MXN");
    setShares("");
    setAvgCost("");
    setTotalCostInput("");
    setCurrentPrice("");
    setDividendYield("");
    setAcquiredDate("");
    setSyncBalance(false);
    setPosError(null);
    setShowPosModal(true);
  }

  async function openNewMetal() {
    setEditingPosId(null);
    setPosAccountId("physical");
    setTicker("XAU-G");
    setPosName("Lingote Oro 24k PAMP Suisse");
    setAssetType("other");
    setPosCurrency("MXN");
    setShares("2.5");
    setAvgCost("");
    setTotalCostInput("");
    setCurrentPrice("");
    setDividendYield("");
    setAcquiredDate("");
    setSyncBalance(false);
    setPosError(null);
    setShowPosModal(true);

    // Fetch live gold spot price per gram in MXN automatically
    setQuoteLoading(true);
    try {
      const res = await fetch("/api/investments/refresh?ticker=XAU-G&currency=MXN");
      if (res.ok) {
        const data = await res.json();
        if (data?.price) setCurrentPrice(String(data.price));
      }
    } catch {
      // User can enter manually or click Cotizar
    } finally {
      setQuoteLoading(false);
    }
  }

  function openEditPosition(pos: InvestmentPosition) {
    setEditingPosId(pos.id);
    setPosAccountId(String(pos.account_id));
    setTicker(pos.ticker);
    setPosName(pos.name || "");
    setAssetType(pos.asset_type);
    setPosCurrency(pos.currency || "MXN");
    setShares(String(pos.shares));
    setAvgCost(pos.avg_cost_cents > 0 ? (pos.avg_cost_cents / 100).toFixed(2) : "");
    setTotalCostInput(
      pos.avg_cost_cents > 0
        ? ((pos.shares * pos.avg_cost_cents) / 100).toFixed(2)
        : ""
    );
    setCurrentPrice((pos.current_price_cents / 100).toFixed(2));
    setDividendYield(pos.annual_dividend_yield > 0 ? String(pos.annual_dividend_yield) : "");
    setAcquiredDate(pos.acquired_date || "");
    setSyncBalance(false);
    setPosError(null);
    setShowPosModal(true);
  }

  async function handleLookupQuote(overrideTicker?: string, overrideCurrency?: string) {
    const tk = (overrideTicker ?? ticker).trim();
    const cur = overrideCurrency ?? posCurrency;
    if (!tk) return;
    setQuoteLoading(true);
    setPosError(null);
    try {
      const res = await fetch(
        `/api/investments/refresh?ticker=${encodeURIComponent(tk)}&currency=${encodeURIComponent(cur)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setPosError(data.error || "No se encontró el precio automático.");
      } else {
        setCurrentPrice(String(data.price));
        if (!posName.trim() && data.name) {
          setPosName(data.name);
        }
      }
    } catch {
      setPosError("Error consultando cotización.");
    } finally {
      setQuoteLoading(false);
    }
  }

  async function handleSavePosition(e: React.FormEvent) {
    e.preventDefault();
    setPosSaving(true);
    setPosError(null);
    try {
      const method = editingPosId ? "PATCH" : "POST";
      const usePhysical = posAccountId === "physical";
      const res = await fetch("/api/investments", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingPosId || undefined,
          accountId: usePhysical ? 0 : Number(posAccountId),
          usePhysicalAccount: usePhysical,
          ticker,
          name: posName,
          assetType,
          currency: posCurrency,
          shares: Number(shares),
          avgCost: avgCost === "" ? 0 : Number(avgCost),
          currentPrice:
            currentPrice === ""
              ? avgCost === ""
                ? 0
                : Number(avgCost)
              : Number(currentPrice),
          annualDividendYield: isMetalCode(ticker)
            ? 0
            : dividendYield === ""
            ? 0
            : Number(dividendYield),
          acquiredDate,
          syncAccountBalance: syncBalance,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPosError(data.error || "No se pudo guardar la posición.");
      } else {
        setShowPosModal(false);
        await loadInvestments();
        if (syncBalance || usePhysical) onRefreshAccounts();
      }
    } catch {
      setPosError("Error de conexión.");
    } finally {
      setPosSaving(false);
    }
  }

  async function handleDeletePosition(pos: InvestmentPosition) {
    if (!confirm(`¿Eliminar ${pos.ticker} de tu portafolio?`)) return;
    await fetch(`/api/investments?id=${pos.id}`, { method: "DELETE" });
    await loadInvestments();
  }

  function openNewDividend(prefillPos?: InvestmentPosition) {
    const defaultAcc =
      (prefillPos && accounts.find((a) => a.id === prefillPos.account_id)) ||
      gbmOrInvAccounts[0] ||
      investmentAccounts[0] ||
      accounts[0];
    setDivAccountId(defaultAcc ? String(defaultAcc.id) : "");
    setDivPositionId(prefillPos ? String(prefillPos.id) : "");
    setDivTicker(prefillPos ? prefillPos.ticker : "");
    setDivGross("");
    setDivTax("");
    setDivCurrency(prefillPos?.currency || defaultAcc?.currency || "MXN");
    setDivPayDate(getTodayIso());
    setDivNotes("");
    setDivRecordIncome(true);
    setDivError(null);
    setShowDivModal(true);
  }

  async function handleSaveDividend(e: React.FormEvent) {
    e.preventDefault();
    setDivSaving(true);
    setDivError(null);
    try {
      const res = await fetch("/api/investments/dividends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: Number(divAccountId),
          positionId: divPositionId ? Number(divPositionId) : null,
          ticker: divTicker,
          grossAmount: Number(divGross),
          taxWithheld: divTax === "" ? 0 : Number(divTax),
          currency: divCurrency,
          payDate: divPayDate,
          notes: divNotes,
          recordAsIncome: divRecordIncome,
          affectBalance: divRecordIncome,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDivError(data.error || "No se pudo registrar el dividendo.");
      } else {
        setShowDivModal(false);
        await loadInvestments();
        if (divRecordIncome) onRefreshAccounts();
      }
    } catch {
      setDivError("Error de conexión.");
    } finally {
      setDivSaving(false);
    }
  }

  async function handleDeleteDividend(id: number) {
    if (!confirm("¿Eliminar este registro de dividendo?")) return;
    await fetch(`/api/investments/dividends?id=${id}`, { method: "DELETE" });
    await loadInvestments();
  }

  async function handleRefreshAllPrices() {
    setRefreshingPrices(true);
    try {
      await fetch("/api/investments/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      await loadInvestments();
    } finally {
      setRefreshingPrices(false);
    }
  }

  const netDividendPreview = Math.max(0, (Number(divGross) || 0) - (Number(divTax) || 0));

  return (
    <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-slate-900 dark:bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              GBM+ · Inversiones, ETFs, FIBRAs y Dividendos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lleva tus acciones, ETFs, FIBRAs, Smart Cash y cobros de dividendos con precios de mercado.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {gbmOrInvAccounts.length === 0 && (
            <button
              type="button"
              onClick={handleQuickCreateGbm}
              disabled={creatingGbm}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {creatingGbm ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Building2 className="w-3.5 h-3.5" />
              )}
              Crear cuenta GBM+
            </button>
          )}
          {positions.length > 0 && (
            <button
              type="button"
              onClick={handleRefreshAllPrices}
              disabled={refreshingPrices}
              className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingPrices ? "animate-spin" : ""}`} />
              Actualizar precios
            </button>
          )}
          <button
            type="button"
            onClick={openNewMetal}
            disabled={accounts.length === 0}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Oro / Plata
          </button>
          <button
            type="button"
            onClick={openNewPosition}
            disabled={accounts.length === 0}
            className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Posición
          </button>
          <button
            type="button"
            onClick={() => openNewDividend()}
            disabled={accounts.length === 0}
            className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Coins className="w-3.5 h-3.5" />
            Dividendo
          </button>
        </div>
      </div>

      {/* Compact BMV schedule, Smart Cash window & GBM commission strip */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800/80 text-[11px] text-slate-600 dark:text-slate-300">
        {bmvStatus && (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span
                className={`w-2 h-2 rounded-full ${
                  bmvStatus.bmvOpen ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
              BMV {bmvStatus.bmvOpen ? "Abierta" : "Cerrada"}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Clock className="w-3 h-3" />
              {bmvStatus.cdmxTime} CDMX (L–V 07:30–14:00)
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Traspaso Smart Cash:{" "}
              <strong
                className={
                  bmvStatus.smartCashOpen
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-400"
                }
              >
                {bmvStatus.smartCashOpen ? "Disponible" : "Fuera de horario"}
              </strong>{" "}
              (L–V 07:30–13:00)
            </span>
          </>
        )}
        <span className="text-slate-500 dark:text-slate-400">
          Comisión GBM Trading MX:{" "}
          <strong className="font-mono text-slate-700 dark:text-slate-200">
            0.25% + IVA (0.29%)
          </strong>{" "}
          en compra y venta
        </span>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-slate-400">Cargando portafolio...</div>
      ) : positions.length === 0 && dividends.length === 0 ? (
        <div className="p-5 rounded-3xl bg-white dark:bg-slate-900/70 border border-dashed border-slate-300 dark:border-slate-800 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Aún no registras emisoras ni dividendos en GBM+
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Agrega tus ETFs (`VOO`, `IVVPESO`), FIBRAs (`FMTY14`, `FUNO11`), acciones (`AAPL`, `NVDA`) o Smart Cash para ver tu plusvalía y llevar el control de dividendos.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* KPIs */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Portafolio (MXN)
                </span>
                <strong className="text-base font-mono text-slate-900 dark:text-white">
                  {formatMoney(summary.totalCurrentMxnCents, "MXN", privacyMode, privacyDigits)}
                </strong>
              </div>
              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Plusvalía / Minusvalía
                </span>
                <strong
                  className={`text-sm sm:text-base font-mono ${
                    summary.totalPnlMxnCents >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {summary.totalPnlMxnCents >= 0 ? "+" : ""}
                  {formatMoney(summary.totalPnlMxnCents, "MXN", privacyMode, privacyDigits)} (
                  {summary.totalPnlPct >= 0 ? "+" : ""}
                  {summary.totalPnlPct.toFixed(2)}%)
                </strong>
              </div>
              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Dividendos este año
                </span>
                <strong className="text-base font-mono text-emerald-600 dark:text-emerald-400">
                  +{formatMoney(summary.yearDividendsMxnCents, "MXN", privacyMode, privacyDigits)}
                </strong>
              </div>
              <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Dividendo anual est.
                </span>
                <strong className="text-base font-mono text-indigo-600 dark:text-indigo-400">
                  +{formatMoney(summary.estimatedAnnualDividendsMxnCents, "MXN", privacyMode, privacyDigits)}
                </strong>
              </div>
            </div>
          )}

          {/* Positions */}
          {positions.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {positions.map((pos) => {
                const isMetal = isMetalCode(pos.ticker);
                const unitLabel = METAL_UNIT_MAP[pos.ticker.toUpperCase()] || "tít.";
                const hasAvgCost = pos.avg_cost_cents > 0;
                const curValCents = Math.round(pos.shares * pos.current_price_cents);
                const costValCents = Math.round(pos.shares * pos.avg_cost_cents);
                const pnlCents = curValCents - costValCents;
                const pnlPct = costValCents > 0 ? (pnlCents / costValCents) * 100 : 0;
                const isUp = pnlCents >= 0;

                return (
                  <div
                    key={pos.id}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                            {pos.ticker}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              isMetal
                                ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {isMetal ? "Metal / Oro" : ASSET_TYPE_LABELS[pos.asset_type]}
                          </span>
                          {pos.annual_dividend_yield > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Yield {pos.annual_dividend_yield}%
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {pos.name} · {pos.account_name}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openNewDividend(pos)}
                          title="Registrar dividendo"
                          className="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 cursor-pointer"
                        >
                          <Coins className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditPosition(pos)}
                          title="Editar posición"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePosition(pos)}
                          title="Eliminar posición"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                          {formatMoney(curValCents, pos.currency, privacyMode, privacyDigits)}
                        </p>
                        {(isMetal || pos.currency === "USD") && usdToMxnRate > 0 && (
                          <p className="text-[11px] font-mono text-sky-600 dark:text-sky-400">
                            {pos.currency === "USD"
                              ? `≈ ${formatMoney(Math.round(curValCents * usdToMxnRate), "MXN", privacyMode, privacyDigits)} MXN`
                              : `≈ ${formatMoney(Math.round(curValCents / usdToMxnRate), "USD", privacyMode, privacyDigits)} USD`}{" "}
                            (TC: {usdToMxnRate.toFixed(2)})
                          </p>
                        )}
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {pos.shares} {unitLabel}
                          {hasAvgCost
                            ? ` · Compra: $${(pos.avg_cost_cents / 100).toFixed(2)}`
                            : " · Sin ticket aún"}{" "}
                          · Hoy: ${(pos.current_price_cents / 100).toFixed(2)}/{unitLabel}
                        </p>
                        {pos.acquired_date && (
                          <p className="text-[10px] text-slate-400 dark:text-slate-500">
                            Comprado el {formatDateEs(pos.acquired_date)}
                          </p>
                        )}
                      </div>
                      {hasAvgCost ? (
                        <div className="text-right shrink-0">
                          <span
                            className={`text-xs font-mono font-semibold block ${
                              isUp
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {isUp ? "+" : ""}
                            {formatMoney(pnlCents, pos.currency, privacyMode, privacyDigits)} (
                            {isUp ? "+" : ""}
                            {pnlPct.toFixed(2)}%)
                          </span>
                          {(isMetal || pos.currency === "USD") && usdToMxnRate > 0 && (
                            <span
                              className={`text-[10px] font-mono block ${
                                isUp
                                  ? "text-emerald-600/80 dark:text-emerald-400/80"
                                  : "text-rose-600/80 dark:text-rose-400/80"
                              }`}
                            >
                              ≈ {isUp ? "+" : ""}
                              {pos.currency === "USD"
                                ? `${formatMoney(Math.round(pnlCents * usdToMxnRate), "MXN", privacyMode, privacyDigits)} MXN`
                                : `${formatMoney(Math.round(pnlCents / usdToMxnRate), "USD", privacyMode, privacyDigits)} USD`}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-full font-medium shrink-0">
                          Agrega costo luego
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Recent Dividends */}
          {dividends.length > 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  Historial de Dividendos y Distribuciones FIBRA
                </h4>
                <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                  Total histórico: +
                  {formatMoney(
                    summary?.allTimeDividendsMxnCents || 0,
                    "MXN",
                    privacyMode,
                    privacyDigits
                  )}
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {dividends.slice(0, 12).map((d) => (
                  <div
                    key={d.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {d.ticker}
                      </span>{" "}
                      <span className="text-slate-500 dark:text-slate-400">
                        · {formatDateEs(d.pay_date)} · {d.account_name}
                      </span>
                      {d.tax_withheld_cents > 0 && (
                        <span className="block text-[10px] text-slate-400">
                          Bruto {formatMoney(d.gross_amount_cents, d.currency, privacyMode, privacyDigits)} − ISR{" "}
                          {formatMoney(d.tax_withheld_cents, d.currency, privacyMode, privacyDigits)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        +{formatMoney(d.net_amount_cents, d.currency, privacyMode, privacyDigits)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteDividend(d.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Eliminar dividendo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Position Modal */}
      {showPosModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">
                {editingPosId
                  ? isMetalCode(ticker)
                    ? "Editar metal físico"
                    : "Editar posición"
                  : isMetalCode(ticker)
                  ? "Nuevo metal físico (Oro / Plata)"
                  : "Nueva posición (GBM / Bolsa)"}
              </h3>
              <button
                type="button"
                onClick={() => setShowPosModal(false)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePosition} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {isMetalCode(ticker) ? "Ubicación / Cuenta" : "Cuenta de inversión"}
                </label>
                <select
                  required
                  value={posAccountId}
                  onChange={(e) => setPosAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  {isMetalCode(ticker) && (
                    <option value="physical">Físico / En casa (sin banco)</option>
                  )}
                  {(investmentAccounts.length > 0 ? investmentAccounts : accounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.institution || a.type})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Tipo de activo
                  </label>
                  <select
                    value={assetType}
                    onChange={(e) => setAssetType(e.target.value as InvestmentAssetType)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="etf">ETF (VOO, IVVPESO)</option>
                    <option value="stock">Acción (AAPL, NVDA)</option>
                    <option value="fibra">FIBRA (FMTY14, FUNO11)</option>
                    <option value="smart_cash">Smart Cash</option>
                    <option value="bond">Bono / CETES</option>
                    <option value="other">Otro</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Moneda
                  </label>
                  <select
                    value={posCurrency}
                    onChange={(e) => {
                      const nextCur = e.target.value;
                      setPosCurrency(nextCur);
                      if (isMetalCode(ticker)) {
                        handleLookupQuote(ticker, nextCur);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="MXN">MXN</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Ticker / Emisora
                  </label>
                  <input
                    type="text"
                    required
                    value={ticker}
                    onChange={(e) => setTicker(e.target.value.toUpperCase())}
                    placeholder="Ej. VOO, FMTY14"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Nombre (opcional)
                  </label>
                  <input
                    type="text"
                    value={posName}
                    onChange={(e) => setPosName(e.target.value)}
                    placeholder="Vanguard S&P 500"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {isMetalCode(ticker) && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { code: "XAU-G", label: "Oro 24k / g" },
                      { code: "XAU-OZ", label: "Oro 24k / oz" },
                      { code: "XAG-G", label: "Plata / g" },
                      { code: "XAG-OZ", label: "Plata / oz" },
                    ].map((preset) => (
                      <button
                        key={preset.code}
                        type="button"
                        onClick={() => {
                          setTicker(preset.code);
                          setCurrentPrice("");
                          handleLookupQuote(preset.code, posCurrency);
                        }}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          ticker.toUpperCase() === preset.code
                            ? "bg-amber-500 text-slate-950"
                            : "bg-white dark:bg-slate-900 border border-amber-300/60 dark:border-amber-500/30 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-amber-800/80 dark:text-amber-200/80">
                    Puedes escribir <strong>lo que pagaste en total en tu ticket</strong> o el{" "}
                    <strong>precio por {METAL_UNIT_MAP[ticker.toUpperCase()]}</strong> — ambos se
                    calculan solos. Si no lo tienes aún, déjalo vacío.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    {isMetalCode(ticker)
                      ? `Peso (${METAL_UNIT_MAP[ticker.toUpperCase()]})`
                      : "Títulos / Acciones"}
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    required
                    value={shares}
                    onChange={(e) => {
                      const nextShares = e.target.value;
                      setShares(nextShares);
                      const sNum = Number(nextShares);
                      const totNum = Number(totalCostInput);
                      if (isMetalCode(ticker) && sNum > 0 && totNum > 0) {
                        setAvgCost((totNum / sNum).toFixed(2));
                      }
                    }}
                    placeholder={isMetalCode(ticker) ? "2.5" : "10"}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    {isMetalCode(ticker)
                      ? `Compra / ${METAL_UNIT_MAP[ticker.toUpperCase()]} (${posCurrency})`
                      : `Precio prom. compra (${posCurrency})`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={avgCost}
                    onChange={(e) => {
                      const nextAvg = e.target.value;
                      setAvgCost(nextAvg);
                      const sNum = Number(shares);
                      const aNum = Number(nextAvg);
                      if (nextAvg === "" || !Number.isFinite(aNum) || aNum <= 0) {
                        setTotalCostInput("");
                      } else if (sNum > 0) {
                        setTotalCostInput((aNum * sNum).toFixed(2));
                      }
                    }}
                    placeholder={isMetalCode(ticker) ? "Opcional (por g)" : "105.50"}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              {isMetalCode(ticker) && (
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Total que pagaste en tu ticket ({posCurrency}, opc.)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalCostInput}
                    onChange={(e) => {
                      const nextTotal = e.target.value;
                      setTotalCostInput(nextTotal);
                      const sNum = Number(shares);
                      const tNum = Number(nextTotal);
                      if (nextTotal === "" || !Number.isFinite(tNum) || tNum <= 0) {
                        setAvgCost("");
                      } else if (sNum > 0) {
                        setAvgCost((tNum / sNum).toFixed(2));
                      }
                    }}
                    placeholder={`Ej. ${posCurrency === "USD" ? "200.00" : "4000.00"} (calcula Compra / ${METAL_UNIT_MAP[ticker.toUpperCase()]} solo)`}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Precio actual de mercado ({posCurrency})
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={currentPrice}
                    onChange={(e) => setCurrentPrice(e.target.value)}
                    placeholder="Igual al de compra si está vacío"
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                  {assetType !== "smart_cash" && (
                    <button
                      type="button"
                      onClick={() => handleLookupQuote()}
                      disabled={quoteLoading || !ticker.trim()}
                      className="px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${quoteLoading ? "animate-spin" : ""}`} />
                      Cotizar
                    </button>
                  )}
                </div>
              </div>

              {(isMetalCode(ticker) || posCurrency === "USD") &&
                Number(shares) > 0 &&
                Number(currentPrice) > 0 && (() => {
                  const sNum = Number(shares);
                  const curVal = sNum * Number(currentPrice);
                  const costPerUnit = Number(avgCost) || 0;
                  const costVal = costPerUnit > 0 ? sNum * costPerUnit : 0;
                  const hasCost = costVal > 0;
                  const pnl = hasCost ? curVal - costVal : 0;
                  const pnlPct = hasCost ? (pnl / costVal) * 100 : 0;
                  const isUsd = posCurrency === "USD";
                  const curValUsd = isUsd ? curVal : curVal / usdToMxnRate;
                  const curValMxn = isUsd ? curVal * usdToMxnRate : curVal;
                  const pnlUsd = isUsd ? pnl : pnl / usdToMxnRate;
                  const pnlMxn = isUsd ? pnl * usdToMxnRate : pnl;

                  return (
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Valor hoy:</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          ${curValUsd.toFixed(2)} USD · ${curValMxn.toFixed(2)} MXN
                        </span>
                      </div>
                      {hasCost && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400">Rendimiento:</span>
                          <span
                            className={`font-mono font-semibold ${
                              pnl >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {pnl >= 0 ? "+" : ""}${pnlUsd.toFixed(2)} USD /{" "}
                            {pnl >= 0 ? "+" : ""}${pnlMxn.toFixed(2)} MXN (
                            {pnl >= 0 ? "+" : ""}
                            {pnlPct.toFixed(2)}%)
                          </span>
                        </div>
                      )}
                      <p className="text-[10px] text-slate-400 font-mono">
                        Tipo de cambio usado: 1 USD = ${usdToMxnRate.toFixed(2)} MXN
                      </p>
                    </div>
                  );
                })()}

              <div className={`grid gap-2.5 ${isMetalCode(ticker) ? "grid-cols-1" : "grid-cols-2"}`}>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Fecha de compra (opc.)
                  </label>
                  <DatePickerEs
                    value={acquiredDate}
                    onChange={setAcquiredDate}
                    align="left"
                    placeholder="DD/MM/AAAA"
                  />
                </div>
                {!isMetalCode(ticker) && (
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Dividend Yield anual % (opc.)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={dividendYield}
                      onChange={(e) => setDividendYield(e.target.value)}
                      placeholder="Ej. 8.5 (FIBRA)"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncBalance}
                  onChange={(e) => setSyncBalance(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-emerald-500"
                />
                Actualizar saldo total de la cuenta con la suma del portafolio
              </label>

              {posError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 p-2.5 rounded-xl">
                  {posError}
                </p>
              )}

              <button
                type="submit"
                disabled={posSaving}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer disabled:opacity-50"
              >
                {posSaving
                  ? "Guardando..."
                  : editingPosId
                  ? "Guardar cambios"
                  : isMetalCode(ticker)
                  ? "Guardar metal físico"
                  : "Agregar posición"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Dividend Modal */}
      {showDivModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">
                Registrar Dividendo / Distribución FIBRA
              </h3>
              <button
                type="button"
                onClick={() => setShowDivModal(false)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDividend} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Cuenta donde se abonó
                </label>
                <select
                  required
                  value={divAccountId}
                  onChange={(e) => setDivAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                >
                  {(investmentAccounts.length > 0 ? investmentAccounts : accounts).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.institution || a.type})
                    </option>
                  ))}
                </select>
              </div>

              {positions.length > 0 && (
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Emisora de tu portafolio (opcional)
                  </label>
                  <select
                    value={divPositionId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDivPositionId(val);
                      const found = positions.find((p) => String(p.id) === val);
                      if (found) {
                        setDivTicker(found.ticker);
                        setDivCurrency(found.currency);
                        setDivAccountId(String(found.account_id));
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">Otra / manual</option>
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.ticker} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Ticker / Emisora
                  </label>
                  <input
                    type="text"
                    required
                    value={divTicker}
                    onChange={(e) => setDivTicker(e.target.value.toUpperCase())}
                    placeholder="Ej. FMTY14, VOO"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Fecha de pago
                  </label>
                  <DatePickerEs value={divPayDate} onChange={setDivPayDate} align="right" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Monto bruto ({divCurrency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={divGross}
                    onChange={(e) => setDivGross(e.target.value)}
                    placeholder="250.00"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    ISR retenido (opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={divTax}
                    onChange={(e) => setDivTax(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              {Number(divGross) > 0 && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2 rounded-xl font-mono">
                  Neto recibido: ${netDividendPreview.toFixed(2)} {divCurrency}
                </p>
              )}

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Notas (opcional, ej. Reembolso de capital)
                </label>
                <input
                  type="text"
                  value={divNotes}
                  onChange={(e) => setDivNotes(e.target.value)}
                  placeholder="Distribución mensual FIBRA / Dividendo trimestral"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={divRecordIncome}
                  onChange={(e) => setDivRecordIncome(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-emerald-500"
                />
                Registrar también como ingreso en Movimientos (Dividendos y FIBRAs)
              </label>

              {divError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 p-2.5 rounded-xl">
                  {divError}
                </p>
              )}

              <button
                type="submit"
                disabled={divSaving}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer disabled:opacity-50"
              >
                {divSaving ? "Guardando..." : "Guardar dividendo"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
