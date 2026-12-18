"use client";

import { useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import { Account, Category } from "@/types/finance";
import { formatDateEs, formatMoney } from "@/lib/format";
import { usePrivacyDigits, usePrivacyMode } from "@/lib/privacy";
import AccountSelect from "./AccountSelect";

interface ReconcileRow {
  lineNumber: number;
  date: string;
  description: string;
  merchant: string;
  type: "expense" | "income";
  amountCents: number;
  installmentsTotal: number;
  installmentsCurrent: number;
  matched: boolean;
  matchedTx: { id: number; date: string; description: string } | null;
  suggestedCategoryId: number | null;
  suggestedCategoryName: string | null;
  selected: boolean;
  categoryId: string;
  isReimbursable: boolean;
}

interface DetectedMetadata {
  bank: "openbank" | "banorte" | "banamex" | "santander" | "generic";
  bankLabel: string;
  last4?: string;
  clabe?: string;
  cutoffDate?: string;
  paymentDueDate?: string;
  pagoNoInteresesCents?: number;
  totalDebtCents?: number;
  creditLimitCents?: number;
}

interface ImportStatementPanelProps {
  accounts: Account[];
  categories: Category[];
  initialAccountId?: string;
  onImported: () => void;
}

const EXAMPLE_MD = `| Fecha | Descripción | Monto |
|---|---|---|
| 12/12/2026 | COSTCO MEXICO | $1,450.00 |
| 13/12/2026 | UBER TRIP | $148.50 |
| 14/12/2026 | AMAZON MX 03/12 | $3,600.00 |`;

export default function ImportStatementPanel({
  accounts,
  categories,
  initialAccountId,
  onImported,
}: ImportStatementPanelProps) {
  const privacyMode = usePrivacyMode();
  const privacyDigits = usePrivacyDigits();
  const [accountId, setAccountId] = useState<string>(
    initialAccountId && accounts.some((a) => String(a.id) === initialAccountId)
      ? initialAccountId
      : accounts[0]
      ? String(accounts[0].id)
      : ""
  );
  const [content, setContent] = useState("");
  const [rows, setRows] = useState<ReconcileRow[]>([]);
  const [metadata, setMetadata] = useState<DetectedMetadata | null>(null);
  const [autoMatchedMsg, setAutoMatchedMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    totalParsed: number;
    matchedCount: number;
    newCount: number;
    totalChargesCents: number;
    totalCreditsCents: number;
  } | null>(null);
  const [affectBalance, setAffectBalance] = useState(false);
  const [updateBalance, setUpdateBalance] = useState("");
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedAccount = accounts.find((a) => String(a.id) === accountId);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    setAutoMatchedMsg(null);
    try {
      const text = await file.text();
      if (!text.trim()) {
        setContent("");
        setError(
          `El archivo "${file.name}" está vacío (0 bytes). Si viene de un PDF con contraseña o escaneado (como suele ocurrir con Santander), primero quítale la contraseña o exporta el texto antes de subirlo.`
        );
        return;
      }
      setContent(text);
    } catch {
      setError("No se pudo leer el archivo seleccionado.");
    }
  }

  async function handleAnalyze(autoDetectAccount = true) {
    if (!content.trim()) {
      setError("Sube o pega tu archivo .md / .csv primero.");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setAutoMatchedMsg(null);
    try {
      const res = await fetch("/api/statement/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: accountId ? Number(accountId) : undefined,
          content,
          autoDetectAccount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo analizar el estado de cuenta.");
        setRows([]);
        setSummary(null);
        setMetadata(null);
      } else {
        if (data.matchedAccountId && String(data.matchedAccountId) !== accountId) {
          setAccountId(String(data.matchedAccountId));
          setAutoMatchedMsg(
            `Tarjeta detectada automáticamente: ${data.account?.name || ""}${
              data.metadata?.last4 ? ` (••${data.metadata.last4})` : ""
            }`
          );
        }
        const mapped: ReconcileRow[] = (data.rows || []).map(
          (r: Omit<ReconcileRow, "selected" | "categoryId" | "isReimbursable">) => ({
            ...r,
            selected: !r.matched,
            categoryId: r.suggestedCategoryId ? String(r.suggestedCategoryId) : "",
            isReimbursable: false,
          })
        );
        setRows(mapped);
        setSummary(data.summary);
        setMetadata(data.metadata || null);
      }
    } catch {
      setError("Error de conexión al analizar.");
    } finally {
      setLoading(false);
    }
  }

  function updateRow(index: number, patch: Partial<ReconcileRow>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  async function handleImport() {
    const chosen = rows.filter((r) => r.selected);
    if (chosen.length === 0 && updateBalance.trim() === "") {
      setError("Marca al menos un movimiento o indica un saldo al corte para actualizar.");
      return;
    }
    setImporting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/statement/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: Number(accountId),
          affectBalance,
          updateBalance: updateBalance.trim() === "" ? null : updateBalance,
          items: chosen.map((r) => ({
            date: r.date,
            type: r.type,
            amountCents: r.amountCents,
            description: r.description,
            merchant: r.merchant,
            categoryId: r.categoryId ? Number(r.categoryId) : null,
            installmentsTotal: r.installmentsTotal,
            installmentsCurrent: r.installmentsCurrent,
            isReimbursable: r.isReimbursable,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo completar la importación.");
      } else {
        setSuccessMsg(
          `Importación lista: ${data.importedCount} movimiento(s) guardados${
            updateBalance.trim() !== "" ? " y saldo actualizado" : ""
          }.`
        );
        setRows([]);
        setSummary(null);
        setMetadata(null);
        setAutoMatchedMsg(null);
        setUpdateBalance("");
        onImported();
      }
    } catch {
      setError("Error de conexión al importar.");
    } finally {
      setImporting(false);
    }
  }

  const selectedCount = rows.filter((r) => r.selected).length;

  return (
    <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">
              Importador y Conciliador de Estados de Cuenta (.md / .csv)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Compara tus movimientos contra el estado de cuenta para evitar duplicados y
              categorizar automático.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setContent(EXAMPLE_MD);
            setError(null);
          }}
          className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline self-start sm:self-center cursor-pointer"
        >
          Cargar ejemplo .md
        </button>
      </div>

      {accounts.length === 0 ? (
        <p className="text-sm text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-3.5">
          Primero registra una cuenta o tarjeta en la pestaña <strong>Cuentas</strong>.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Cuenta o tarjeta del estado de cuenta
              </label>
              <AccountSelect
                accounts={accounts}
                value={accountId}
                onChange={setAccountId}
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Subir archivo (.md, .csv, .txt)
              </label>
              <label className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer transition">
                <FileUp className="w-4 h-4 text-indigo-500" />
                Elegir archivo de estado de cuenta
                <input
                  type="file"
                  accept=".md,.markdown,.csv,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
              Contenido Markdown, CSV o líneas (Fecha + Concepto + Monto)
            </label>
            <textarea
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={`| Fecha | Descripción | Monto |\n| 14/12/2026 | COSTCO | $1,249.50 |\n\nTambién acepta líneas simples: 14/12/2026 UBER 145.00`}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs sm:text-sm">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => handleAnalyze(true)}
            disabled={loading || !content.trim()}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Analizar, comparar y categorizar
          </button>

          {autoMatchedMsg && (
            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 text-indigo-800 dark:text-indigo-200 text-xs flex items-center justify-between gap-2 flex-wrap">
              <span>{autoMatchedMsg}</span>
            </div>
          )}

          {summary && rows.length > 0 && (
            <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
              {metadata && metadata.bank !== "generic" && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-500/25 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                      Estado de cuenta detectado: {metadata.bankLabel}
                      {metadata.last4 ? ` ••${metadata.last4}` : ""}
                    </span>
                    {metadata.cutoffDate && (
                      <span className="text-[11px] text-indigo-700 dark:text-indigo-300">
                        Corte: <strong>{formatDateEs(metadata.cutoffDate)}</strong>
                        {metadata.paymentDueDate
                          ? ` • Límite de pago: ${formatDateEs(metadata.paymentDueDate)}`
                          : ""}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                    {metadata.pagoNoInteresesCents !== undefined && (
                      <div className="px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-indigo-100 dark:border-indigo-500/20">
                        <span className="text-slate-500 dark:text-slate-400 block">
                          Pago sin intereses
                        </span>
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {formatMoney(
                            metadata.pagoNoInteresesCents,
                            selectedAccount?.currency || "MXN",
                            privacyMode,
                            privacyDigits
                          )}
                        </strong>
                      </div>
                    )}
                    {metadata.totalDebtCents !== undefined && (
                      <div className="px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-indigo-100 dark:border-indigo-500/20">
                        <span className="text-slate-500 dark:text-slate-400 block">
                          Saldo deudor total
                        </span>
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {formatMoney(
                            metadata.totalDebtCents,
                            selectedAccount?.currency || "MXN",
                            privacyMode,
                            privacyDigits
                          )}
                        </strong>
                      </div>
                    )}
                    {metadata.creditLimitCents !== undefined && (
                      <div className="px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-indigo-100 dark:border-indigo-500/20">
                        <span className="text-slate-500 dark:text-slate-400 block">
                          Límite de crédito
                        </span>
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {formatMoney(
                            metadata.creditLimitCents,
                            selectedAccount?.currency || "MXN",
                            privacyMode,
                            privacyDigits
                          )}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 block">Detectados</span>
                  <strong className="text-base text-slate-900 dark:text-white">
                    {summary.totalParsed}
                  </strong>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25">
                  <span className="text-emerald-700 dark:text-emerald-300 block">
                    Ya registrados
                  </span>
                  <strong className="text-base text-emerald-800 dark:text-emerald-200">
                    {summary.matchedCount}
                  </strong>
                </div>
                <div className="p-3 rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25">
                  <span className="text-sky-700 dark:text-sky-300 block">Nuevos</span>
                  <strong className="text-base text-sky-800 dark:text-sky-200">
                    {summary.newCount}
                  </strong>
                </div>
                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
                  <span className="text-rose-700 dark:text-rose-300 block">Cargos en doc.</span>
                  <strong className="text-sm font-mono text-rose-800 dark:text-rose-200">
                    {formatMoney(
                      summary.totalChargesCents,
                      selectedAccount?.currency || "MXN",
                      privacyMode,
                      privacyDigits
                    )}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedCount} de {rows.length} marcados para importar
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => prev.map((r) => ({ ...r, selected: !r.matched })))
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Solo nuevos
                  </button>
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: true })))}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: false })))}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
                  >
                    Ninguno
                  </button>
                </div>
              </div>

              <div className="max-h-96 overflow-y-auto space-y-2 pr-0.5">
                {rows.map((row, idx) => {
                  const catOptions = categories.filter((c) => c.type === row.type);
                  return (
                    <div
                      key={`${row.lineNumber}-${idx}`}
                      className={`p-3 rounded-2xl border space-y-2 transition ${
                        row.selected
                          ? "bg-white dark:bg-slate-950 border-indigo-300 dark:border-indigo-500/40"
                          : "bg-slate-50/80 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 opacity-75"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => updateRow(idx, { selected: e.target.checked })}
                            className="mt-1 rounded border-slate-300 dark:border-slate-700 text-indigo-500 focus:ring-indigo-500 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {row.description}
                              </span>
                              {row.matched ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                                  Ya registrado ({formatDateEs(row.matchedTx?.date || row.date)})
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-semibold">
                                  Nuevo
                                </span>
                              )}
                              {row.installmentsTotal > 1 && (
                                <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                                  {row.installmentsCurrent}/{row.installmentsTotal} MSI
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDateEs(row.date)} •{" "}
                              {row.type === "income" ? "Abono / Ingreso" : "Cargo / Gasto"}
                            </p>
                          </div>
                        </label>

                        <span
                          className={`text-xs font-mono font-bold whitespace-nowrap ${
                            row.type === "income"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {row.type === "income" ? "+" : "-"}
                          {formatMoney(
                            row.amountCents,
                            selectedAccount?.currency || "MXN",
                            privacyMode,
                            privacyDigits
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-6">
                        <select
                          value={row.categoryId}
                          onChange={(e) => updateRow(idx, { categoryId: e.target.value })}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="">Sin categoría</option>
                          {catOptions.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>

                        {row.type === "expense" && (
                          <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.isReimbursable}
                              onChange={(e) =>
                                updateRow(idx, { isReimbursable: e.target.checked })
                              }
                              className="rounded border-slate-300 dark:border-slate-700 text-amber-500"
                            />
                            Por fuera / terceros
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={affectBalance}
                    onChange={(e) => setAffectBalance(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-indigo-500"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white block">
                      Sumar/descontar estos movimientos al saldo actual
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Déjalo desactivado (Solo historial) si abajo vas a escribir el saldo final
                      exacto de tu estado de cuenta.
                    </span>
                  </div>
                </label>

                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Actualizar saldo / deuda final de{" "}
                    <strong>{selectedAccount?.name}</strong> según el corte (opcional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={updateBalance}
                    onChange={(e) => setUpdateBalance(e.target.value)}
                    placeholder={`Opcional (${selectedAccount?.type === "credit" ? "ej. deuda al corte" : "saldo final"})`}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  {metadata && (metadata.totalDebtCents !== undefined || metadata.pagoNoInteresesCents !== undefined) && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {metadata.totalDebtCents !== undefined && (
                        <button
                          type="button"
                          onClick={() => setUpdateBalance((metadata.totalDebtCents! / 100).toFixed(2))}
                          className="px-2.5 py-1 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-medium cursor-pointer transition"
                        >
                          Usar saldo deudor total ({formatMoney(metadata.totalDebtCents, selectedAccount?.currency || "MXN", privacyMode, privacyDigits)})
                        </button>
                      )}
                      {metadata.pagoNoInteresesCents !== undefined && (
                        <button
                          type="button"
                          onClick={() => setUpdateBalance((metadata.pagoNoInteresesCents! / 100).toFixed(2))}
                          className="px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-medium cursor-pointer transition"
                        >
                          Usar pago sin intereses ({formatMoney(metadata.pagoNoInteresesCents, selectedAccount?.currency || "MXN", privacyMode, privacyDigits)})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleImport}
                disabled={importing || (selectedCount === 0 && updateBalance.trim() === "")}
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition"
              >
                {importing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                Importar {selectedCount} movimiento(s)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
