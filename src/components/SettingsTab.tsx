"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  MessageSquare,
  Play,
  Plus,
  Shield,
  Smartphone,
  Trash2,
} from "lucide-react";
import { Account, Category } from "@/types/finance";
import { formatMoney } from "@/lib/format";
import {
  setPrivacyDigits,
  togglePrivacyMode,
  usePrivacyDigits,
  usePrivacyMode,
} from "@/lib/privacy";
import ImportStatementPanel from "./ImportStatementPanel";

interface AutomationTokenRow {
  id: number;
  label: string;
  source: "apple_pay" | "sms" | "email" | "general";
  token_prefix: string;
  default_affect_balance: number;
  last_used_at: string | null;
  created_at: string;
}

interface AutomationLogRow {
  id: number;
  source: string;
  status: string;
  summary: string;
  raw_excerpt: string;
  transaction_id: number | null;
  created_at: string;
}

interface SettingsTabProps {
  accounts: Account[];
  categories: Category[];
  initialImportAccountId?: string;
  onRefresh: () => void;
  onOpenSecurity: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  apple_pay: "Apple Pay",
  sms: "SMS Banco",
  email: "Correo Banco",
  general: "General",
};

const GOOGLE_APPS_SCRIPT = `// Pega esto en script.google.com (Cuenta de Gmail donde llegan tus alertas bancarias)
// Crea un Trigger (Activador) cada 5 minutos ejecutando revisarCorreosBancos()
const FINANZAS_URL = "https://gastos.ddavalos.me/api/ingest";
const FINANZAS_TOKEN = "PEGA_AQUI_TU_TOKEN_DE_CORREO";
const LABEL_PROCESADO = "FinanzasProcesado";

function revisarCorreosBancos() {
  let label = GmailApp.getUserLabelByName(LABEL_PROCESADO);
  if (!label) label = GmailApp.createLabel(LABEL_PROCESADO);

  // Busca correos recientes de tus bancos que aún no tengan la etiqueta
  const query = '(from:(banamex OR banorte OR santander OR bbva OR openbank OR mercadopago OR nu OR bitso OR hsbc) OR subject:(compra OR cargo OR SPEI OR transferencia OR retiro)) -label:' + LABEL_PROCESADO + ' newer_than:2d';
  const threads = GmailApp.search(query, 0, 15);

  for (const thread of threads) {
    const messages = thread.getMessages();
    const lastMsg = messages[messages.length - 1];
    const subject = lastMsg.getSubject() || "";
    const body = (lastMsg.getPlainBody() || "").slice(0, 1500);

    const res = UrlFetchApp.fetch(FINANZAS_URL, {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + FINANZAS_TOKEN },
      payload: JSON.stringify({
        source: "email",
        subject: subject,
        text: body
      }),
      muteHttpExceptions: true
    });

    const code = res.getResponseCode();
    if (code >= 200 && code < 300) {
      thread.addLabel(label);
    }
  }
}`;

export default function SettingsTab({
  accounts,
  categories,
  initialImportAccountId,
  onRefresh,
  onOpenSecurity,
}: SettingsTabProps) {
  const privacyMode = usePrivacyMode();
  const privacyDigits = usePrivacyDigits();
  const [tokens, setTokens] = useState<AutomationTokenRow[]>([]);
  const [logs, setLogs] = useState<AutomationLogRow[]>([]);
  const [label, setLabel] = useState("Apple Pay iPhone");
  const [source, setSource] = useState<"apple_pay" | "sms" | "email" | "general">("apple_pay");
  const [defaultAffectBalance, setDefaultAffectBalance] = useState(true);
  const [creatingToken, setCreatingToken] = useState(false);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openGuide, setOpenGuide] = useState<"apple_pay" | "sms" | "email" | null>("apple_pay");

  // Simulator state
  const [simSource, setSimSource] = useState<"apple_pay" | "sms" | "email">("sms");
  const [simText, setSimText] = useState(
    "Banamex: Compra aprobada por $349.00 en COSTCO con tu tarjeta term 5986"
  );
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAutomation = useCallback(async () => {
    try {
      const res = await fetch("/api/automation/tokens");
      if (!res.ok) return;
      const data = await res.json();
      setTokens(data.tokens || []);
      setLogs(data.logs || []);
    } catch {
      // Ignore fetch failure
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/automation/tokens")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setTokens(data.tokens || []);
        setLogs(data.logs || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;
    setCreatingToken(true);
    setError(null);
    setNewRawToken(null);
    try {
      const res = await fetch("/api/automation/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, source, defaultAffectBalance }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo crear el token.");
      } else {
        setNewRawToken(data.rawToken);
        await loadAutomation();
      }
    } finally {
      setCreatingToken(false);
    }
  }

  async function handleDeleteToken(id: number) {
    if (!confirm("¿Revocar este token? Los atajos que lo usen dejarán de funcionar.")) return;
    await fetch(`/api/automation/tokens?id=${id}`, { method: "DELETE" });
    await loadAutomation();
  }

  async function handleSimulate() {
    setSimLoading(true);
    setSimResult(null);
    setError(null);
    try {
      const payload =
        simSource === "apple_pay"
          ? {
              source: "apple_pay",
              amount: "189.00",
              merchant: "Starbucks",
              cardName: accounts[0]?.name || "Costco",
            }
          : {
              source: simSource,
              text: simText,
              subject: simSource === "email" ? "Alerta de movimiento bancario" : undefined,
            };

      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo procesar la prueba.");
      } else {
        setSimResult(
          data.duplicate
            ? `Duplicado detectado (ya existía movimiento #${data.transactionId}).`
            : `Registrado en "${data.account?.name}" • Categoría: ${
                data.category || "Sin categoría"
              } • Monto: $${((data.parsed?.amountCents || 0) / 100).toFixed(2)}`
        );
        await loadAutomation();
        onRefresh();
      }
    } finally {
      setSimLoading(false);
    }
  }

  const endpointUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/ingest`
      : "https://gastos.ddavalos.me/api/ingest";

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Ajustes, Importador y Automatización
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Concilia estados de cuenta .md y conecta Apple Pay, SMS o correos bancarios.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSecurity}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Shield className="w-3.5 h-3.5 text-emerald-500" />
          Ir a Seguridad y 2FA
        </button>
      </div>

      {/* 0. Privacy Mode Digits Setting */}
      <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              {privacyMode ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Privacidad (Vista del ojito)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Elige cuántos dígitos visibles mostrar en montos al activar el ojito (mínimo 2,
                máximo 5).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={togglePrivacyMode}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              privacyMode
                ? "bg-amber-500/20 border-amber-500/40 text-amber-800 dark:text-amber-200"
                : "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            }`}
          >
            {privacyMode ? "Ojito: Activado" : "Ojito: Desactivado"}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { digits: 2, desc: "Solo centavos" },
            { digits: 3, desc: "Centavos + 1 dígito" },
            { digits: 4, desc: "Centavos + 2 dígitos" },
            { digits: 5, desc: "Centavos + 3 dígitos" },
          ].map((opt) => {
            const active = privacyDigits === opt.digits;
            return (
              <button
                key={opt.digits}
                type="button"
                onClick={() => setPrivacyDigits(opt.digits)}
                className={`p-2.5 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? "bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-200"
                    : "bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <span className="block text-xs font-bold">{opt.digits} dígitos</span>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {opt.desc}
                </span>
                <span className="block text-[11px] font-mono font-semibold mt-1 text-slate-900 dark:text-white">
                  {formatMoney(2081033, "MXN", true, opt.digits)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
          <span className="text-slate-600 dark:text-slate-400">
            Ejemplo con <strong>$20,810.33</strong>:
          </span>
          <span className="font-mono font-bold text-slate-900 dark:text-white">
            {formatMoney(2081033, "MXN", true, privacyDigits)}
          </span>
        </div>
      </div>

      {/* 1. Statement Markdown Importer & Reconciler */}
      <ImportStatementPanel
        key={initialImportAccountId || "default"}
        accounts={accounts}
        categories={categories}
        initialAccountId={initialImportAccountId}
        onImported={onRefresh}
      />

      {/* 2. Webhook Endpoint & Tokens */}
      <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">
              Endpoint y Tokens para Apple Pay, SMS y Correos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Crea una clave secreta para autenticar tus Atajos de iPhone o script de correo sin
              compartir tu contraseña.
            </p>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              URL del Endpoint (POST)
            </span>
            <code className="text-xs font-mono text-emerald-700 dark:text-emerald-300 truncate block">
              {endpointUrl}
            </code>
          </div>
          <button
            type="button"
            onClick={() => handleCopy("endpoint-url", endpointUrl)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
          >
            {copiedKey === "endpoint-url" ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" /> Copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" /> Copiar URL
              </>
            )}
          </button>
        </div>

        <form onSubmit={handleCreateToken} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Nombre (ej. Apple Pay iPhone)"
            className="sm:col-span-4 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
          />
          <select
            value={source}
            onChange={(e) => {
              const next = e.target.value as "apple_pay" | "sms" | "email" | "general";
              setSource(next);
              setLabel(
                next === "apple_pay"
                  ? "Apple Pay iPhone"
                  : next === "sms"
                  ? "SMS Banco iPhone"
                  : next === "email"
                  ? "Correos Banco"
                  : "Webhook General"
              );
            }}
            className="sm:col-span-3 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
          >
            <option value="apple_pay">Apple Pay</option>
            <option value="sms">SMS Banco</option>
            <option value="email">Correos Banco</option>
            <option value="general">General</option>
          </select>
          <label className="sm:col-span-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={defaultAffectBalance}
              onChange={(e) => setDefaultAffectBalance(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-emerald-500"
            />
            Actualizar saldo auto
          </label>
          <button
            type="submit"
            disabled={creatingToken}
            className="sm:col-span-2 py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {creatingToken ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            Crear
          </button>
        </form>

        {newRawToken && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/40 space-y-2">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
              Copia tu token ahora (por seguridad no se volverá a mostrar completo):
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-500/30 font-mono text-xs text-slate-900 dark:text-amber-100 break-all">
                {newRawToken}
              </code>
              <button
                type="button"
                onClick={() => handleCopy("new-raw-token", newRawToken)}
                className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedKey === "new-raw-token" ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copiar
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {tokens.length > 0 && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {tokens.map((t) => (
              <div
                key={t.id}
                className="p-3 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {t.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      {SOURCE_LABELS[t.source] || t.source}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px]">
                      {t.default_affect_balance === 1 ? "Mueve saldo" : "Solo historial"}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {t.token_prefix}
                    {t.last_used_at ? ` • Último uso: ${t.last_used_at}` : " • Sin usar aún"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteToken(t.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  title="Revocar token"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Quick Simulator */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Probar detección automática ahora (Simulador)
            </span>
            <select
              value={simSource}
              onChange={(e) => {
                const next = e.target.value as "apple_pay" | "sms" | "email";
                setSimSource(next);
                setSimResult(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs"
            >
              <option value="sms">Simular SMS Banco</option>
              <option value="email">Simular Correo Banco</option>
              <option value="apple_pay">Simular Apple Pay</option>
            </select>
          </div>
          {simSource !== "apple_pay" && (
            <input
              type="text"
              value={simText}
              onChange={(e) => setSimText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-slate-200"
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSimulate}
              disabled={simLoading || accounts.length === 0}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {simLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              Probar y guardar movimiento
            </button>
            {simResult && (
              <span className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                {simResult}
              </span>
            )}
            {error && <span className="text-xs text-rose-600 dark:text-rose-400">{error}</span>}
          </div>
        </div>

        {logs.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Últimos eventos recibidos
            </p>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 text-[11px]">
              {logs.map((log) => (
                <div key={log.id} className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      [{SOURCE_LABELS[log.source] || log.source}]
                    </span>{" "}
                    <span className="text-slate-600 dark:text-slate-300">{log.summary}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                      log.status === "ok"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : log.status === "duplicate"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3. Step-by-step Guides for Apple Pay, SMS & Emails */}
      <div className="space-y-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Guías listas para configurar después
        </h3>

        {/* Guide A: Apple Pay */}
        <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenGuide(openGuide === "apple_pay" ? null : "apple_pay")}
            className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  1. Apple Pay en iPhone (100% automático al pagar)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Usa Atajos → Automatización → Transacción (Wallet) sin pedir confirmación.
                </p>
              </div>
            </div>
            {openGuide === "apple_pay" ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {openGuide === "apple_pay" && (
            <div className="px-4 pb-4 pt-1 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>
                  Arriba crea un token de tipo <strong>Apple Pay</strong> y cópialo.
                </li>
                <li>
                  Abre la app <strong>Atajos (Shortcuts)</strong> en tu iPhone → pestaña{" "}
                  <strong>Automatización</strong> → botón <strong>+</strong>.
                </li>
                <li>
                  Elige <strong>Transacción</strong> (Wallet / Apple Pay), selecciona tus tarjetas,
                  deja activa la opción <strong>Ejecutar de inmediato</strong> y pulsa{" "}
                  <strong>Siguiente</strong> → <strong>Nueva automatización en blanco</strong>.
                </li>
                <li>
                  Agrega la acción <strong>Obtener contenido de URL</strong> con:
                </li>
              </ol>
              <pre className="p-3 rounded-2xl bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">{`URL: ${endpointUrl}
Método: POST
Cabeceras (Headers):
  Authorization: Bearer TU_TOKEN_APPLE_PAY
  Content-Type: application/json
Cuerpo (JSON):
  source: "apple_pay"
  amount: [Entrada de atajo -> Monto]
  merchant: [Entrada de atajo -> Comercio]
  cardName: [Entrada de atajo -> Tarjeta o pase]`}</pre>
            </div>
          )}
        </div>

        {/* Guide B: SMS Banco */}
        <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenGuide(openGuide === "sms" ? null : "sms")}
            className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  2. SMS del banco en iPhone (Atajos → Mensaje)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Detecta banco, últimos 4 dígitos, monto y si fue cargo o abono desde el texto SMS.
                </p>
              </div>
            </div>
            {openGuide === "sms" ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {openGuide === "sms" && (
            <div className="px-4 pb-4 pt-1 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>
                  Crea un token tipo <strong>SMS Banco</strong> arriba.
                </li>
                <li>
                  En iPhone ve a <strong>Atajos → Automatización → + → Mensaje</strong>.
                </li>
                <li>
                  En <strong>El mensaje contiene</strong> crea una automatización por palabra clave
                  (ej. <code>compra</code>, <code>cargo</code>, <code>SPEI</code> o{" "}
                  <code>retiro</code>). *(Nota: iOS pide tocar la notificación para confirmar SMS).*
                </li>
                <li>
                  Agrega <strong>Obtener contenido de URL</strong> apuntando a{" "}
                  <code>{endpointUrl}</code>:
                </li>
              </ol>
              <pre className="p-3 rounded-2xl bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">{`Método: POST
Cabeceras:
  Authorization: Bearer TU_TOKEN_SMS
  Content-Type: application/json
Cuerpo (JSON):
  source: "sms"
  text: [Entrada de atajo -> Contenido]`}</pre>
            </div>
          )}
        </div>

        {/* Guide C: Correos Banco */}
        <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setOpenGuide(openGuide === "email" ? null : "email")}
            className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  3. Correos del banco 24/7 (Gmail + Google Apps Script)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Registra compras físicas, en línea y SPEIs recibidos o enviados sin tocar el
                  iPhone.
                </p>
              </div>
            </div>
            {openGuide === "email" ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {openGuide === "email" && (
            <div className="px-4 pb-4 pt-1 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>
                  Crea un token tipo <strong>Correos Banco</strong> arriba.
                </li>
                <li>
                  Entra a <strong>script.google.com</strong> con tu cuenta de Gmail y pega el código
                  de abajo (reemplazando <code>PEGA_AQUI_TU_TOKEN_DE_CORREO</code>).
                </li>
                <li>
                  En el menú izquierdo abre <strong>Activadores (Reloj)</strong> →{" "}
                  <strong>Agregar activador</strong> → ejecuta <code>revisarCorreosBancos</code>{" "}
                  cada <strong>5 minutos</strong>.
                </li>
              </ol>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => handleCopy("apps-script", GOOGLE_APPS_SCRIPT)}
                  className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === "apps-script" ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copiar script
                    </>
                  )}
                </button>
                <pre className="p-3 pt-10 rounded-2xl bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                  {GOOGLE_APPS_SCRIPT}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
