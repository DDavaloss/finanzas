"use client";

import { useEffect, useState } from "react";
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
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  Share2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  LockKeyhole,
  GripVertical,
  ArchiveRestore,
} from "lucide-react";
import { Account, AccountRole, AccountType, ExternalAccount } from "@/types/finance";
import {
  calculateYieldCents,
  formatClabe,
  formatDateEs,
  formatMoney,
  maskSensitiveText,
  MONTH_NAMES_ES,
} from "@/lib/format";
import { computeFxPerformance } from "@/lib/fx";
import DatePickerEs from "./DatePickerEs";
import InvestmentsSection from "./InvestmentsSection";
import { usePrivacyDigits, usePrivacyMode } from "@/lib/privacy";
import {
  formatShortDateEs,
  getBankCycleRule,
  getNextCardCycleInfo,
  getStatementReminderInfo,
  suggestPaymentFromCutoff,
  suggestStatementDelayDays,
} from "@/lib/mx-calendar";
import {
  detectBankColor,
  formatExternalRefLabel,
  getExternalBankColor,
} from "@/lib/bank-colors";

interface AccountsTabProps {
  accounts: Account[];
  externalAccounts?: ExternalAccount[];
  totpEnabled: boolean;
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

const CLABE_REQUIRED_TYPES = new Set<AccountType>(["debit", "credit"]);
const PRESET_CURRENCIES = ["MXN", "USD", "EUR", "CAD", "GBP", "JPY", "CHF", "USDT", "BTC", "ETH"];
const COLORS = [
  "#00529B",
  "#C8102E",
  "#EC0000",
  "#001391",
  "#DB0011",
  "#E60028",
  "#5B2EFF",
  "#009EE3",
  "#820AD1",
  "#003087",
  "#000000",
  "#10b981",
  "#f97316",
  "#ec4899",
  "#eab308",
];

function detectAutoColor(accType: AccountType, inst: string, accName: string): string | null {
  if (accType === "cash") return "#10b981";
  return detectBankColor(inst, accName);
}

async function resizeCardImage(file: File): Promise<string> {
  const targetW = 430;
  const targetH = 265; // Exact 8.6 x 5.3 cm ratio
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen."));
      el.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo procesar la imagen.");

    const srcRatio = img.width / img.height;
    const dstRatio = targetW / targetH;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;

    if (srcRatio > dstRatio) {
      sw = img.height * dstRatio;
      sx = (img.width - sw) / 2;
    } else if (srcRatio < dstRatio) {
      sh = img.width / dstRatio;
      sy = (img.height - sh) / 2;
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL("image/webp", 0.82);
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.84);
    }
    if (dataUrl.length > 235_000) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.68);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function AccountsTab({
  accounts,
  externalAccounts = [],
  totpEnabled,
  onRefresh,
}: AccountsTabProps) {
  const privacyMode = usePrivacyMode();
  const privacyDigits = usePrivacyDigits();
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
  const [acquiredDate, setAcquiredDate] = useState("");
  const [purchaseExchangeRate, setPurchaseExchangeRate] = useState("");
  const [histFxLoading, setHistFxLoading] = useState(false);
  const [annualRate, setAnnualRate] = useState("");
  const [autoYield, setAutoYield] = useState(true);
  const [lastYieldDate, setLastYieldDate] = useState("");
  const [includeInNetWorth, setIncludeInNetWorth] = useState(true);
  const [minBalance, setMinBalance] = useState("");
  const [balance, setBalance] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [cutoffDay, setCutoffDay] = useState("");
  const [paymentDay, setPaymentDay] = useState("");
  const [paymentDayManual, setPaymentDayManual] = useState(false);
  const [statementReadyDays, setStatementReadyDays] = useState("");
  const [annualFee, setAnnualFee] = useState("");
  const [annualFeeMonth, setAnnualFeeMonth] = useState("");
  const [clabe, setClabe] = useState("");
  const [originalClabe, setOriginalClabe] = useState("");
  const [unlockClabeEdit, setUnlockClabeEdit] = useState(false);
  const [securityCode, setSecurityCode] = useState("");
  const [securityPassword, setSecurityPassword] = useState("");
  const [showOptionalBank, setShowOptionalBank] = useState(false);
  const [accountNumber, setAccountNumber] = useState("");
  const [clientNumber, setClientNumber] = useState("");
  const [bankUsername, setBankUsername] = useState("");
  const [branchOffice, setBranchOffice] = useState("");
  const [cardImage, setCardImage] = useState("");
  const [imageProcessing, setImageProcessing] = useState(false);

  const [color, setColor] = useState("#10b981");
  const [colorManual, setColorManual] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fxLoading, setFxLoading] = useState(false);
  const [aboningId, setAboningId] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [dragAccountId, setDragAccountId] = useState<number | null>(null);
  const [filterType, setFilterType] = useState<"all" | AccountType>("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedDetailsId, setExpandedDetailsId] = useState<number | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareName, setShareName] = useState("Daniel Davalos G.");
  const [selectedShareIds, setSelectedShareIds] = useState<number[]>([]);
  const [showExtForm, setShowExtForm] = useState(false);
  const [extPersonName, setExtPersonName] = useState("");
  const [extBankName, setExtBankName] = useState("");
  const [extClabeRef, setExtClabeRef] = useState("");
  const [extCardRef, setExtCardRef] = useState("");
  const [extLoading, setExtLoading] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);
  const [archivedAccounts, setArchivedAccounts] = useState<Account[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/accounts?archived=1", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list = (data.accounts || []) as Account[];
        setArchivedAccounts(list.filter((a) => a.is_archived === 1));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [accounts]);

  const effectiveCurrency =
    currencyChoice === "OTHER"
      ? customCurrency.trim().toUpperCase().slice(0, 6) || "USD"
      : currencyChoice;

  const isClabeRequired = CLABE_REQUIRED_TYPES.has(type);
  const accountsWithClabe = accounts.filter((a) => Boolean(a.clabe) && a.id !== editingId);
  const canEditClabeField =
    editingId === null || originalClabe === "" || unlockClabeEdit;
  const needsClabeSecurityCheck =
    editingId !== null && originalClabe !== "" && unlockClabeEdit && clabe !== originalClabe;

  const cutoffNum = Number(cutoffDay);
  const bankCycleRule = getBankCycleRule(institution, name);
  const paymentSuggestion =
    type === "credit" && cutoffNum >= 1 && cutoffNum <= 31
      ? suggestPaymentFromCutoff(cutoffNum, institution, name)
      : null;
  const statementBankSuggestion = suggestStatementDelayDays(institution, name);

  async function handleAddExternalAccount(e: React.FormEvent) {
    e.preventDefault();
    setExtError(null);
    setExtLoading(true);
    try {
      const res = await fetch("/api/external-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personName: extPersonName,
          bankName: extBankName,
          clabeRef: extClabeRef,
          cardRef: extCardRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExtError(data.error || "No se pudo guardar la cuenta externa.");
      } else {
        setExtPersonName("");
        setExtBankName("");
        setExtClabeRef("");
        setExtCardRef("");
        setShowExtForm(false);
        onRefresh();
      }
    } finally {
      setExtLoading(false);
    }
  }

  async function handleDeleteExternalAccount(id: number, personName: string) {
    if (!confirm(`¿Eliminar a "${personName}" de tus cuentas externas guardadas?`)) return;
    await fetch(`/api/external-accounts?id=${id}`, { method: "DELETE" });
    onRefresh();
  }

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
    setAcquiredDate("");
    setPurchaseExchangeRate("");
    setAnnualRate("");
    setAutoYield(true);
    setLastYieldDate("");
    setIncludeInNetWorth(true);
    setMinBalance("");
    setBalance("");
    setCreditLimit("");
    setCutoffDay("");
    setPaymentDay("");
    setPaymentDayManual(false);
    setStatementReadyDays("");
    setAnnualFee("");
    setAnnualFeeMonth("");
    setClabe("");
    setOriginalClabe("");
    setUnlockClabeEdit(true);
    setSecurityCode("");
    setSecurityPassword("");
    setShowOptionalBank(false);
    setAccountNumber("");
    setClientNumber("");
    setBankUsername("");
    setBranchOffice("");
    setCardImage("");
    setColor("#10b981");
    setColorManual(false);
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
    setAcquiredDate(acc.acquired_date || "");
    setPurchaseExchangeRate(
      acc.purchase_exchange_rate > 0 ? String(acc.purchase_exchange_rate) : ""
    );
    setAnnualRate(acc.annual_rate > 0 ? String(acc.annual_rate) : "");
    setAutoYield(acc.auto_yield === 1);
    setLastYieldDate(acc.last_yield_date || "");
    setIncludeInNetWorth(acc.include_in_net_worth !== 0);
    setMinBalance(acc.min_balance_cents > 0 ? (acc.min_balance_cents / 100).toFixed(2) : "");
    setBalance((acc.balance_cents / 100).toFixed(2));
    setCreditLimit(
      acc.credit_limit_cents > 0 ? (acc.credit_limit_cents / 100).toFixed(2) : ""
    );
    setCutoffDay(acc.cutoff_day ? String(acc.cutoff_day) : "");
    setPaymentDay(acc.payment_day ? String(acc.payment_day) : "");
    setPaymentDayManual(Boolean(acc.payment_day));
    setStatementReadyDays(
      acc.statement_ready_days !== null && acc.statement_ready_days !== undefined
        ? String(acc.statement_ready_days)
        : ""
    );
    setAnnualFee(acc.annual_fee_cents > 0 ? (acc.annual_fee_cents / 100).toFixed(2) : "");
    setAnnualFeeMonth(
      acc.annual_fee_month !== null && acc.annual_fee_month !== undefined
        ? String(acc.annual_fee_month)
        : ""
    );
    const existingClabe = acc.clabe || "";
    setClabe(existingClabe);
    setOriginalClabe(existingClabe);
    setUnlockClabeEdit(existingClabe === "");
    setSecurityCode("");
    setSecurityPassword("");

    const hasOptional = Boolean(
      acc.account_number || acc.client_number || acc.bank_username || acc.branch_office
    );
    setShowOptionalBank(hasOptional);
    setAccountNumber(acc.account_number || "");
    setClientNumber(acc.client_number || "");
    setBankUsername(acc.bank_username || "");
    setBranchOffice(acc.branch_office || "");
    setCardImage(acc.card_image || "");

    setColor(acc.color || "#10b981");
    setColorManual(true);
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

  async function fetchHistoricalFxRate() {
    if (effectiveCurrency === "MXN") {
      setPurchaseExchangeRate("1");
      return;
    }
    setHistFxLoading(true);
    setError(null);
    try {
      const qs = acquiredDate
        ? `?currency=${encodeURIComponent(effectiveCurrency)}&date=${encodeURIComponent(acquiredDate)}`
        : `?currency=${encodeURIComponent(effectiveCurrency)}`;
      const res = await fetch(`/api/fx${qs}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo consultar el tipo de cambio de esa fecha.");
      } else {
        setPurchaseExchangeRate(String(data.rateToMxn));
      }
    } catch {
      setError("Error consultando tipo de cambio histórico.");
    } finally {
      setHistFxLoading(false);
    }
  }

  async function handleCardImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageProcessing(true);
    setError(null);
    try {
      const resized = await resizeCardImage(file);
      setCardImage(resized);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error procesando la imagen.");
    } finally {
      setImageProcessing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanClabe = clabe.replace(/\D/g, "").slice(0, 18);
    if (isClabeRequired && cleanClabe.length !== 18) {
      setError("La CLABE interbancaria es obligatoria y debe tener 18 dígitos.");
      return;
    }
    if (cleanClabe.length > 0 && cleanClabe.length !== 18) {
      setError("La CLABE interbancaria debe tener exactamente 18 dígitos.");
      return;
    }

    if (needsClabeSecurityCheck) {
      if (totpEnabled && securityCode.replace(/\D/g, "").length !== 6) {
        setError("Ingresa tu código 2FA de 6 dígitos para confirmar el cambio de CLABE.");
        return;
      }
      if (!totpEnabled && !securityPassword) {
        setError("Ingresa tu contraseña para confirmar el cambio de CLABE.");
        return;
      }
    }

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
        acquiredDate: effectiveCurrency === "MXN" ? "" : acquiredDate,
        purchaseExchangeRate:
          effectiveCurrency === "MXN" ? 0 : Number(purchaseExchangeRate) || 0,
        annualRate:
          type === "savings" || type === "investment" || type === "debit"
            ? Number(annualRate) || 0
            : 0,
        autoYield:
          type === "savings" || type === "investment" || type === "debit"
            ? autoYield && (Number(annualRate) || 0) > 0
            : false,
        lastYieldDate:
          type !== "credit" && autoYield && lastYieldDate ? lastYieldDate : undefined,
        minBalance: type !== "credit" && minBalance ? Number(minBalance) || 0 : 0,
        balance: balance === "" ? 0 : Number(balance),
        creditLimit: type === "credit" ? Number(creditLimit) || 0 : 0,
        cutoffDay: type === "credit" && cutoffDay ? Number(cutoffDay) : null,
        paymentDay: type === "credit" && paymentDay ? Number(paymentDay) : null,
        statementReadyDays:
          type === "credit" && statementReadyDays.trim() !== ""
            ? Number(statementReadyDays)
            : null,
        annualFee: type === "credit" && annualFee ? Number(annualFee) || 0 : 0,
        annualFeeMonth:
          type === "credit" && annualFeeMonth !== "" ? Number(annualFeeMonth) : null,
        clabe: cleanClabe,
        accountNumber,
        clientNumber,
        bankUsername,
        branchOffice,
        cardImage: type === "credit" || type === "debit" ? cardImage : "",
        securityCode: needsClabeSecurityCheck ? securityCode : undefined,
        securityPassword: needsClabeSecurityCheck ? securityPassword : undefined,
        color,
        includeInNetWorth: type === "cash" ? includeInNetWorth : true,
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

  async function handleDelete(acc: Account) {
    const hasBalance = acc.balance_cents !== 0;
    const balanceLabel = formatMoney(acc.balance_cents, acc.currency);
    const msg = hasBalance
      ? `⚠️ "${acc.name}" tiene ${acc.type === "credit" ? "una deuda" : "un saldo"} de ${balanceLabel}.\n\nNo se borrará definitivamente: se moverá a "Cuentas archivadas" y podrás restaurarla cuando quieras.\n\n¿Archivar "${acc.name}"?`
      : `¿Eliminar o archivar "${acc.name}"?\n\nSi tiene movimientos o inversiones, se moverá a "Cuentas archivadas" para que puedas restaurarla.`;
    if (!confirm(msg)) return;
    await fetch(`/api/accounts/${acc.id}`, { method: "DELETE" });
    onRefresh();
  }

  async function handleRestoreAccount(acc: Account) {
    await fetch(`/api/accounts/${acc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: false }),
    });
    onRefresh();
  }

  async function handleForceDeleteAccount(acc: Account) {
    if (
      !confirm(
        `¿Eliminar DEFINITIVAMENTE "${acc.name}"? Esta acción no se puede deshacer (solo funciona si no tiene movimientos).`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/accounts/${acc.id}?force=1`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "No se pudo eliminar definitivamente.");
      return;
    }
    onRefresh();
  }

  async function saveReorder(nextList: Account[]) {
    setReordering(true);
    try {
      await fetch("/api/accounts/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds: nextList.map((a) => a.id) }),
      });
      onRefresh();
    } finally {
      setReordering(false);
    }
  }

  const filteredAccounts =
    filterType === "all" ? accounts : accounts.filter((a) => a.type === filterType);

  function moveAccount(accId: number, delta: -1 | 1) {
    const filteredIdx = filteredAccounts.findIndex((a) => a.id === accId);
    const targetFilteredIdx = filteredIdx + delta;
    if (
      filteredIdx < 0 ||
      targetFilteredIdx < 0 ||
      targetFilteredIdx >= filteredAccounts.length ||
      reordering
    ) {
      return;
    }
    const targetId = filteredAccounts[targetFilteredIdx].id;
    const fromFull = accounts.findIndex((a) => a.id === accId);
    const toFull = accounts.findIndex((a) => a.id === targetId);
    if (fromFull < 0 || toFull < 0) return;
    const copy = [...accounts];
    const [item] = copy.splice(fromFull, 1);
    copy.splice(toFull, 0, item);
    saveReorder(copy);
  }

  function handleDrop(targetAccId: number) {
    if (dragAccountId === null || dragAccountId === targetAccId || reordering) {
      setDragAccountId(null);
      return;
    }
    const fromFull = accounts.findIndex((a) => a.id === dragAccountId);
    const toFull = accounts.findIndex((a) => a.id === targetAccId);
    setDragAccountId(null);
    if (fromFull < 0 || toFull < 0) return;
    const copy = [...accounts];
    const [item] = copy.splice(fromFull, 1);
    copy.splice(toFull, 0, item);
    saveReorder(copy);
  }

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Clipboard fallback ignored
    }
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
    const feeStr = formatMoney(acc.annual_fee_cents, acc.currency, privacyMode, privacyDigits);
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

  const accountsWithAnyClabe = accounts.filter((a) => Boolean(a.clabe));
  const nonCreditWithClabe = accountsWithAnyClabe.filter((a) => a.type !== "credit");
  const hasMixedClabeTypes =
    nonCreditWithClabe.length > 0 && nonCreditWithClabe.length < accountsWithAnyClabe.length;

  function openShareModal() {
    setSelectedShareIds(accountsWithAnyClabe.map((a) => a.id));
    setShowShareModal(true);
  }

  function toggleShareAccount(id: number) {
    setSelectedShareIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function formatAccountShareTitle(acc: Account): string {
    return acc.institution.trim() || acc.name.trim();
  }

  const selectedShareAccounts = accountsWithAnyClabe.filter((a) =>
    selectedShareIds.includes(a.id)
  );

  function buildShareText(masked: boolean): string {
    if (selectedShareAccounts.length === 0) return "";
    const holder = (shareName.trim() || "Daniel Davalos G.").replace(/^\*+|\*+$/g, "");
    const entries = selectedShareAccounts.map(
      (acc) =>
        `*${formatAccountShareTitle(acc)}*\n- \`\`\`CLABE:\`\`\` ${
          masked ? formatClabe(acc.clabe, true) : acc.clabe
        }`
    );
    return `*${holder}*\n\n${entries.join("\n")}`;
  }

  const realShareText = buildShareText(false);
  const previewShareText = buildShareText(privacyMode);
  const bulkWhatsappHref = `https://wa.me/?text=${encodeURIComponent(realShareText)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Cuentas y Tarjetas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Arrastra o usa ↑↓ para ordenar • CLABE, WhatsApp, días hábiles e imágenes
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {accountsWithAnyClabe.length > 0 && (
            <button
              type="button"
              onClick={openShareModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold transition cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-emerald-500" />
              Compartir CLABEs
            </button>
          )}
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Agregar
          </button>
        </div>
      </div>

      {accounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "all", label: "Todas", count: accounts.length, alwaysShow: true },
              {
                key: "debit",
                label: "Débito",
                count: accounts.filter((a) => a.type === "debit").length,
                alwaysShow: true,
              },
              {
                key: "credit",
                label: "Crédito",
                count: accounts.filter((a) => a.type === "credit").length,
                alwaysShow: true,
              },
              {
                key: "savings",
                label: "Ahorro / SOFIPO",
                count: accounts.filter((a) => a.type === "savings").length,
                alwaysShow: true,
              },
              {
                key: "cash",
                label: "Efectivo / Divisas",
                count: accounts.filter((a) => a.type === "cash").length,
                alwaysShow: true,
              },
              {
                key: "investment",
                label: "Inversión / GBM",
                count: accounts.filter((a) => a.type === "investment").length,
                alwaysShow: true,
              },
              {
                key: "crypto",
                label: "Cripto",
                count: accounts.filter((a) => a.type === "crypto").length,
                alwaysShow: false,
              },
            ] as Array<{ key: "all" | AccountType; label: string; count: number; alwaysShow: boolean }>
          )
            .filter((item) => item.alwaysShow || item.count > 0)
            .map((item) => {
              const active = filterType === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilterType(item.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                    active
                      ? "bg-emerald-500 border-emerald-500 text-slate-950"
                      : "bg-white dark:bg-slate-900/80 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                      active
                        ? "bg-slate-950/15 text-slate-950"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
        </div>
      )}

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
      ) : filteredAccounts.length === 0 ? (
        <div className="p-8 text-center rounded-3xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none">
          <p className="text-slate-700 dark:text-slate-300 font-medium text-sm">
            No tienes cuentas registradas en esta categoría.
          </p>
          <button
            type="button"
            onClick={() => setFilterType("all")}
            className="mt-3 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs cursor-pointer"
          >
            Ver todas las cuentas
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAccounts.map((acc, index) => {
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
            const cycleInfo = isCredit
              ? getNextCardCycleInfo(acc.cutoff_day, acc.payment_day, acc.institution, acc.name)
              : null;
            const statementInfo = isCredit
              ? getStatementReminderInfo(
                  acc.cutoff_day,
                  acc.institution,
                  acc.name,
                  acc.statement_ready_days
                )
              : null;
            const hasOptionalDetails = Boolean(
              acc.account_number || acc.client_number || acc.bank_username || acc.branch_office
            );
            const whatsappText = `*Daniel Davalos G.*\n\n*${formatAccountShareTitle(acc)}*\n- \`\`\`CLABE:\`\`\` ${acc.clabe}`;
            const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

            return (
              <div
                key={acc.id}
                draggable
                onDragStart={() => setDragAccountId(acc.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(acc.id)}
                className={`relative overflow-hidden rounded-3xl bg-white dark:bg-slate-900/80 border shadow-sm dark:shadow-none p-5 flex flex-col justify-between gap-4 transition ${
                  dragAccountId === acc.id
                    ? "border-emerald-500 opacity-75"
                    : "border-slate-200 dark:border-slate-800/80"
                }`}
              >
                <div
                  className="absolute top-0 left-0 right-0 h-1"
                  style={{ backgroundColor: acc.color }}
                />

                {/* Card Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    {acc.card_image ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={acc.card_image}
                        alt={acc.name}
                        className="w-20 sm:w-24 aspect-[86/53] rounded-lg object-cover shadow-md border border-black/10 dark:border-white/15 shrink-0"
                      />
                    ) : (
                      <div
                        className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${acc.color}25`, color: acc.color }}
                      >
                        {renderIcon(acc.type)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-slate-900 dark:text-white leading-tight truncate">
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
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {TYPE_LABELS[acc.type]}
                        {acc.institution ? ` • ${acc.institution}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <span
                      className="hidden sm:inline-flex p-1.5 text-slate-300 dark:text-slate-600 cursor-grab"
                      title="Arrastrar para reordenar"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    <button
                      type="button"
                      onClick={() => moveAccount(acc.id, -1)}
                      disabled={index === 0 || reordering}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 cursor-pointer"
                      title="Subir"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveAccount(acc.id, 1)}
                      disabled={index === filteredAccounts.length - 1 || reordering}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-25 cursor-pointer"
                      title="Bajar"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(acc)}
                      className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-500/10 transition cursor-pointer"
                      title="Editar cuenta"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(acc)}
                      className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      title="Eliminar o archivar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Balance & Details */}
                <div className="space-y-3">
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
                      {formatMoney(acc.balance_cents, acc.currency, privacyMode, privacyDigits)}
                    </p>

                    {acc.type === "cash" && acc.include_in_net_worth === 0 && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        Excluida de patrimonio y liquidez
                      </span>
                    )}

                    {acc.currency !== "MXN" && (
                      <div className="mt-1.5 space-y-1.5">
                        <p className="text-xs text-sky-600 dark:text-sky-400/90 font-mono">
                          ≈ {formatMoney(mxnEquivCents, "MXN", privacyMode, privacyDigits)} MXN (TC
                          hoy: {acc.exchange_rate})
                        </p>
                        {acc.purchase_exchange_rate > 0 && (() => {
                          const fxPerf = computeFxPerformance(acc);
                          const isUp = fxPerf.pnlMxnCents >= 0;
                          return (
                            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-1 text-[11px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 dark:text-slate-400">
                                  Compra{acc.acquired_date ? ` (${formatDateEs(acc.acquired_date)})` : ""}:{" "}
                                  <strong className="font-mono text-slate-700 dark:text-slate-200">
                                    ${acc.purchase_exchange_rate.toFixed(2)}
                                  </strong>
                                </span>
                                <span
                                  className={`font-mono font-semibold ${
                                    isUp
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-rose-600 dark:text-rose-400"
                                  }`}
                                >
                                  {isUp ? "+" : ""}
                                  {formatMoney(fxPerf.pnlMxnCents, "MXN", privacyMode, privacyDigits)} (
                                  {isUp ? "+" : ""}
                                  {fxPerf.pnlPct.toFixed(2)}%)
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {fxPerf.diffPerUnit >= 0 ? "+" : ""}
                                  ${fxPerf.diffPerUnit.toFixed(2)} MXN por {acc.currency}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    fxPerf.signal === "sell"
                                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                      : fxPerf.signal === "buy_dip"
                                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                      : "bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                  }`}
                                >
                                  {fxPerf.signalLabel}
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {/* CLABE + WhatsApp Share */}
                  {acc.clabe && (
                    <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                          CLABE Interbancaria
                        </span>
                        <span className="block text-xs font-mono text-slate-800 dark:text-slate-200 truncate">
                          {formatClabe(acc.clabe, privacyMode)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopy(`clabe-${acc.id}`, acc.clabe)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {copiedKey === `clabe-${acc.id}` ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" /> Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Copiar
                            </>
                          )}
                        </button>
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                          title="Compartir CLABE por WhatsApp"
                        >
                          <Share2 className="w-3 h-3" /> WhatsApp
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Optional Bank Details Toggle */}
                  {hasOptionalDetails && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDetailsId(expandedDetailsId === acc.id ? null : acc.id)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        {expandedDetailsId === acc.id ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        {expandedDetailsId === acc.id
                          ? "Ocultar datos bancarios"
                          : "Ver datos bancarios"}
                      </button>

                      {expandedDetailsId === acc.id && (
                        <div className="mt-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2 text-[11px]">
                          {acc.account_number && (
                            <div className="flex items-center justify-between gap-1 col-span-2 sm:col-span-1">
                              <div className="min-w-0">
                                <span className="text-slate-400 block">No. Cuenta</span>
                                <span className="font-mono text-slate-800 dark:text-slate-200 truncate block">
                                  {maskSensitiveText(acc.account_number, privacyMode)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(`accnum-${acc.id}`, acc.account_number)
                                }
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                              >
                                {copiedKey === `accnum-${acc.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          )}
                          {acc.client_number && (
                            <div className="flex items-center justify-between gap-1 col-span-2 sm:col-span-1">
                              <div className="min-w-0">
                                <span className="text-slate-400 block">No. Cliente</span>
                                <span className="font-mono text-slate-800 dark:text-slate-200 truncate block">
                                  {maskSensitiveText(acc.client_number, privacyMode)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopy(`client-${acc.id}`, acc.client_number)
                                }
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                              >
                                {copiedKey === `client-${acc.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          )}
                          {acc.bank_username && (
                            <div className="min-w-0">
                              <span className="text-slate-400 block">Usuario</span>
                              <span className="font-mono text-slate-800 dark:text-slate-200 truncate block">
                                {maskSensitiveText(acc.bank_username, privacyMode)}
                              </span>
                            </div>
                          )}
                          {acc.branch_office && (
                            <div className="min-w-0">
                              <span className="text-slate-400 block">Sucursal</span>
                              <span className="text-slate-800 dark:text-slate-200 truncate block">
                                {acc.branch_office}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {!isCredit && acc.min_balance_cents > 0 && (
                    <div>
                      {acc.balance_cents < acc.min_balance_cents ? (
                        <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Faltan{" "}
                          {formatMoney(
                            acc.min_balance_cents - acc.balance_cents,
                            acc.currency,
                            privacyMode,
                            privacyDigits
                          )}{" "}
                          para el mínimo (
                          {formatMoney(
                            acc.min_balance_cents,
                            acc.currency,
                            privacyMode,
                            privacyDigits
                          )}
                          )
                        </p>
                      ) : acc.annual_rate === 0 && acc.balance_cents > acc.min_balance_cents ? (
                        <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 text-[11px] font-medium">
                          <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                          Excedente sin rendimiento:{" "}
                          {formatMoney(
                            acc.balance_cents - acc.min_balance_cents,
                            acc.currency,
                            privacyMode,
                            privacyDigits
                          )}{" "}
                          (mínimo{" "}
                          {formatMoney(
                            acc.min_balance_cents,
                            acc.currency,
                            privacyMode,
                            privacyDigits
                          )}
                          )
                        </p>
                      ) : (
                        <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Cumple mínimo (
                          {formatMoney(
                            acc.min_balance_cents,
                            acc.currency,
                            privacyMode,
                            privacyDigits
                          )}
                          )
                        </p>
                      )}
                    </div>
                  )}

                  {accYield && (
                    <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <Sparkles className="w-3.5 h-3.5" /> {acc.annual_rate}% Anual
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch(`/api/accounts/${acc.id}`, {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ autoYield: acc.auto_yield !== 1 }),
                              });
                              onRefresh();
                            }}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
                              acc.auto_yield === 1
                                ? "bg-emerald-500 text-slate-950"
                                : "bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                            }`}
                            title="Activa o desactiva el abono automático diario de interés compuesto"
                          >
                            {acc.auto_yield === 1 ? "Auto diario ✓" : "Activar auto diario"}
                          </button>
                          {accYield.dailyCents >= 1 && (
                            <button
                              type="button"
                              onClick={() => handleAbonarDia(acc, accYield.dailyCents)}
                              disabled={aboningId === acc.id}
                              className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50"
                            >
                              {aboningId === acc.id ? "Abonando..." : "+ Abonar día"}
                            </button>
                          )}
                        </div>
                      </div>
                      {acc.auto_yield === 1 && acc.last_yield_date && (
                        <p className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                          Último abono automático: <strong>{formatDateEs(acc.last_yield_date)}</strong>
                        </p>
                      )}
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Diario</p>
                          <p className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                            +{formatMoney(accYield.dailyCents, acc.currency, privacyMode, privacyDigits)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Mensual</p>
                          <p className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                            +{formatMoney(accYield.monthlyCents, acc.currency, privacyMode, privacyDigits)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500 dark:text-slate-400">Anual</p>
                          <p className="text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                            +{formatMoney(accYield.annualCents, acc.currency, privacyMode, privacyDigits)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {isCredit && (
                    <div className="space-y-2">
                      {acc.credit_limit_cents > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                            <span>Uso: {utilization}%</span>
                            <span>
                              Disponible:{" "}
                              {formatMoney(
                                Math.max(0, acc.credit_limit_cents - acc.balance_cents),
                                acc.currency,
                                privacyMode,
                                privacyDigits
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
                        </div>
                      )}

                      {cycleInfo && (cycleInfo.cutoffDate || cycleInfo.paymentDate) && (
                        <div className="text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5 pt-1">
                          {cycleInfo.cutoffDate && (
                            <p>
                              Próximo corte:{" "}
                              <strong>{formatShortDateEs(cycleInfo.cutoffDate)}</strong> (en{" "}
                              {cycleInfo.daysToCutoff}d)
                              {cycleInfo.cutoffShiftDirection === "earlier"
                                ? " • adelantado a hábil anterior"
                                : cycleInfo.cutoffShiftDirection === "later"
                                ? " • recorrido a hábil siguiente"
                                : ""}
                            </p>
                          )}
                          {cycleInfo.paymentDate && (
                            <p>
                              Pago límite:{" "}
                              <strong>{formatShortDateEs(cycleInfo.paymentDate)}</strong> (en{" "}
                              {cycleInfo.daysToPayment}d)
                              {cycleInfo.paymentShifted ? " • recorrido a hábil siguiente" : ""}
                            </p>
                          )}
                          {statementInfo && (
                            <p className="text-indigo-700 dark:text-indigo-300">
                              Estado de cuenta:{" "}
                              <strong>{formatShortDateEs(statementInfo.readyDate)}</strong> (
                              {statementInfo.delayBusinessDays}d hábiles
                              {statementInfo.adjustedForNonBusinessDays
                                ? " • ajustado por inhábil"
                                : ""}
                              )
                            </p>
                          )}
                        </div>
                      )}

                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatAnnualFeeLabel(acc)}
                      </p>

                      {cycleInfo?.purchaseTip && (
                        <div
                          className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                            cycleInfo.purchaseTip.tone === "ideal"
                              ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-200"
                              : cycleInfo.purchaseTip.tone === "wait"
                              ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-200"
                              : "bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/25 text-sky-800 dark:text-sky-200"
                          }`}
                        >
                          <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{cycleInfo.purchaseTip.text}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* GBM+ / Investments & Dividends Portfolio */}
      <InvestmentsSection accounts={accounts} onRefreshAccounts={onRefresh} />

      {/* Saved External Accounts */}
      <div className="rounded-3xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800/80 shadow-sm dark:shadow-none p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white text-sm sm:text-base">
              Cuentas externas guardadas (para envíos)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Guarda nombre, banco (con color automático) y últimos dígitos de CLABE, tarjeta o ambas
              (ej. <code>299</code> o <code>7013/086</code>). Se prioriza la CLABE.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setExtError(null);
              setShowExtForm(!showExtForm);
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {showExtForm ? "Cancelar" : "Agregar externa"}
          </button>
        </div>

        {showExtForm && (
          <form
            onSubmit={handleAddExternalAccount}
            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            {extError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{extError}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={extPersonName}
                onChange={(e) => setExtPersonName(e.target.value)}
                placeholder="Nombre de la persona"
                maxLength={80}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
              <div className="relative flex items-center">
                <span
                  className="w-3 h-3 rounded-full absolute left-3 border border-black/10 dark:border-white/20"
                  style={{ backgroundColor: getExternalBankColor(extBankName) }}
                  title="Color automático del banco"
                />
                <input
                  type="text"
                  required
                  value={extBankName}
                  onChange={(e) => setExtBankName(e.target.value)}
                  placeholder="Banco (ej. Banamex, BBVA, Nu, Actinver)"
                  maxLength={60}
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                inputMode="text"
                maxLength={22}
                value={extClabeRef}
                onChange={(e) =>
                  setExtClabeRef(e.target.value.replace(/[^0-9/]/g, "").slice(0, 22))
                }
                placeholder="CLABE (ej. 299, 7013/086 o 18 dígitos)"
                className="sm:col-span-5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
              <input
                type="text"
                inputMode="text"
                maxLength={22}
                value={extCardRef}
                onChange={(e) =>
                  setExtCardRef(e.target.value.replace(/[^0-9/]/g, "").slice(0, 22))
                }
                placeholder="Tarjeta (ej. 086, 7013 o 16 dígitos)"
                className="sm:col-span-4 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={extLoading}
                className="sm:col-span-3 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {extLoading ? "..." : "Guardar"}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Puedes llenar CLABE, Tarjeta o ambas; se mostrará primero la CLABE.
            </p>
          </form>
        )}

        {externalAccounts.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            Aún no tienes cuentas externas guardadas. También puedes agregarlas al hacer un{" "}
            <strong>Traspaso → A cuenta externa</strong>.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {externalAccounts.map((ext) => {
              const bankColor = getExternalBankColor(ext.bank_name, ext.color);
              const primaryLabel = formatExternalRefLabel({
                clabeRef: ext.clabe_ref,
                cardRef: ext.card_ref,
                refType: ext.ref_type,
                last3: ext.last3,
              });
              const hasBoth = Boolean(ext.clabe_ref && ext.card_ref);
              const initial = (ext.person_name || ext.bank_name || "?").trim().charAt(0).toUpperCase();

              return (
                <div
                  key={ext.id}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-sm"
                      style={{ backgroundColor: bankColor }}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {ext.person_name}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        <span className="font-semibold" style={{ color: bankColor }}>
                          {ext.bank_name}
                        </span>
                        {primaryLabel ? ` • ${primaryLabel}` : ""}
                      </p>
                      {hasBoth && (
                        <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          Tarjeta **{ext.card_ref}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteExternalAccount(ext.id, ext.person_name)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                    title="Eliminar cuenta externa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Archived Accounts */}
      {archivedAccounts.length > 0 && (
        <div className="rounded-3xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 p-4 space-y-3">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <ArchiveRestore className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Cuentas archivadas ({archivedAccounts.length})
              </span>
            </div>
            {showArchived ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showArchived && (
            <div className="space-y-2 pt-1">
              {archivedAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {acc.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {acc.institution || TYPE_LABELS[acc.type]} ·{" "}
                      {formatMoney(acc.balance_cents, acc.currency, privacyMode, privacyDigits)}
                    </p>

                    {acc.type === "cash" && acc.include_in_net_worth === 0 && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        Excluida de patrimonio y liquidez
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRestoreAccount(acc)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      Restaurar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleForceDeleteAccount(acc)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      title="Eliminar definitivamente (solo sin movimientos)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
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
                    onChange={(e) => {
                      const nextType = e.target.value as AccountType;
                      setType(nextType);
                      if (!colorManual) {
                        const auto = detectAutoColor(nextType, institution, name);
                        if (auto) setColor(auto);
                      }
                    }}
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

              {type === "cash" && (
                <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeInNetWorth}
                    onChange={(e) => setIncludeInNetWorth(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-emerald-500"
                  />
                  <span>
                    <strong className="block">Contar en Patrimonio Neto y Liquidez</strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Desactívalo si no quieres sumar este efectivo, divisa o metal físico al
                      total disponible ni al patrimonio neto.
                    </span>
                  </span>
                </label>
              )}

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
                <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 space-y-3">
                  <div>
                    <label className="block text-xs text-sky-700 dark:text-sky-300 font-medium mb-1">
                      Tipo de cambio actual a MXN (1 {effectiveCurrency} = ? MXN)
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
                        Consultar hoy
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-sky-200/70 dark:border-sky-500/20 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-sky-700 dark:text-sky-300 mb-1">
                        Fecha en que los obtuviste / compraste
                      </label>
                      <DatePickerEs
                        value={acquiredDate}
                        onChange={setAcquiredDate}
                        align="left"
                        placeholder="DD/MM/AAAA"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-sky-700 dark:text-sky-300 mb-1">
                        TC de ese día (MXN) para medir ganancia/pérdida
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          step="0.0001"
                          min="0"
                          inputMode="decimal"
                          value={purchaseExchangeRate}
                          onChange={(e) => setPurchaseExchangeRate(e.target.value)}
                          placeholder="Ej. 20.50"
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={fetchHistoricalFxRate}
                          disabled={histFxLoading}
                          title="Buscar tipo de cambio de la fecha seleccionada"
                          className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <RefreshCw className={`w-3 h-3 ${histFxLoading ? "animate-spin" : ""}`} />
                          {acquiredDate ? "De fecha" : "Hoy"}
                        </button>
                      </div>
                    </div>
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
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setName(nextName);
                    if (!colorManual) {
                      const auto = detectAutoColor(type, institution, nextName);
                      if (auto) setColor(auto);
                    }
                  }}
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
                    onChange={(e) => {
                      const nextInst = e.target.value;
                      setInstitution(nextInst);
                      if (!colorManual) {
                        const auto = detectAutoColor(type, nextInst, name);
                        if (auto) setColor(auto);
                      }
                    }}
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

              {/* CLABE Interbancaria */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    CLABE Interbancaria (18 dígitos){" "}
                    {isClabeRequired ? (
                      <span className="text-rose-500">*</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(opcional)</span>
                    )}
                  </label>
                  {editingId && originalClabe !== "" && !unlockClabeEdit && (
                    <button
                      type="button"
                      onClick={() => setUnlockClabeEdit(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      <LockKeyhole className="w-3 h-3" /> Cambiar CLABE
                    </button>
                  )}
                </div>

                {(type === "savings" || type === "investment") && (
                  <div className="space-y-1.5">
                    {accountsWithClabe.length > 0 && canEditClabeField && (
                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          {type === "investment"
                            ? "Vincular CLABE de tu cuenta principal (opcional)"
                            : "Vincular CLABE de otra cuenta (opcional)"}
                        </label>
                        <select
                          value={accountsWithClabe.find((a) => a.clabe === clabe)?.clabe ?? ""}
                          onChange={(e) => setClabe(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                        >
                          <option value="">
                            {type === "investment"
                              ? "Usar CLABE propia de Trading MX / Dejar vacía"
                              : "Sin vincular / Escribir manualmente"}
                          </option>
                          {accountsWithClabe.map((a) => (
                            <option key={a.id} value={a.clabe}>
                              {a.name}
                              {a.last4 ? ` (••${a.last4})` : ""}
                              {a.institution ? ` — ${a.institution}` : ""} (••{a.clabe.slice(-4)})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {type === "investment" ? (
                      <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 text-[11px] text-sky-800 dark:text-sky-200 leading-relaxed">
                        <strong>Tip GBM+ / Trading MX:</strong> Puedes vincular la CLABE de tu
                        cuenta principal (Smart Cash) o escribir abajo la{" "}
                        <strong>CLABE propia</strong> de tu estrategia de Trading MX. Si transfieres
                        por SPEI directo a la CLABE propia de Trading MX,{" "}
                        <strong>
                          el dinero cae directo ahí sin esperar el traspaso interno desde Smart Cash
                        </strong>
                        .
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        En Ahorro / SOFIPO la CLABE es opcional; puedes dejarla vacía o vincular la
                        de otra cuenta.
                      </p>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={18}
                  required={isClabeRequired}
                  readOnly={!canEditClabeField}
                  value={clabe}
                  onChange={(e) => setClabe(e.target.value.replace(/\D/g, "").slice(0, 18))}
                  placeholder={
                    isClabeRequired
                      ? "000000000000000000"
                      : "Opcional (18 dígitos o vinculada)"
                  }
                  className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-sm ${
                    !canEditClabeField
                      ? "bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400"
                      : "bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white"
                  }`}
                />

                {needsClabeSecurityCheck && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2">
                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                      <LockKeyhole className="w-3.5 h-3.5 shrink-0" />
                      {totpEnabled
                        ? "Seguridad 2FA requerida para cambiar la CLABE"
                        : "Confirma tu contraseña para cambiar la CLABE"}
                    </p>
                    {totpEnabled ? (
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={securityCode}
                        onChange={(e) =>
                          setSecurityCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="Código 2FA de 6 dígitos"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 text-slate-900 dark:text-white font-mono text-sm"
                      />
                    ) : (
                      <input
                        type="password"
                        required
                        value={securityPassword}
                        onChange={(e) => setSecurityPassword(e.target.value)}
                        placeholder="Tu contraseña actual"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 text-slate-900 dark:text-white text-sm"
                      />
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowOptionalBank(!showOptionalBank)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {showOptionalBank ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  Datos bancarios opcionales (cuenta, cliente, usuario, sucursal)
                </button>

                {showOptionalBank && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Número de cuenta
                      </label>
                      <input
                        type="text"
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="Opcional"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Número de cliente
                      </label>
                      <input
                        type="text"
                        value={clientNumber}
                        onChange={(e) => setClientNumber(e.target.value)}
                        placeholder="Opcional"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Usuario
                      </label>
                      <input
                        type="text"
                        value={bankUsername}
                        onChange={(e) => setBankUsername(e.target.value)}
                        placeholder="Opcional"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        Sucursal
                      </label>
                      <input
                        type="text"
                        value={branchOffice}
                        onChange={(e) => setBranchOffice(e.target.value)}
                        placeholder="Opcional"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Card Image Upload (8.6 x 5.3 cm) */}
              {(type === "credit" || type === "debit") && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Imagen de la tarjeta (8.6 × 5.3 cm)
                      </span>
                      <span className="block text-[11px] text-slate-400">
                        Se redimensiona automáticamente para identificarla en Cuentas y Movimientos.
                      </span>
                    </div>
                    {cardImage && (
                      <button
                        type="button"
                        onClick={() => setCardImage("")}
                        className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer shrink-0"
                      >
                        Quitar imagen
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {cardImage && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={cardImage}
                        alt="Vista previa tarjeta"
                        className="w-28 aspect-[86/53] rounded-xl object-cover border border-slate-300 dark:border-slate-700 shadow-sm shrink-0"
                      />
                    )}
                    <label className="flex-1 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer transition">
                      <ImagePlus className="w-4 h-4 text-emerald-500" />
                      {imageProcessing
                        ? "Procesando..."
                        : cardImage
                        ? "Cambiar imagen"
                        : "Subir imagen de tarjeta"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleCardImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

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
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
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
                      <label className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-200 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={autoYield}
                          onChange={(e) => setAutoYield(e.target.checked)}
                          className="mt-0.5 rounded border-emerald-300 dark:border-emerald-700 text-emerald-500"
                        />
                        <span>
                          <strong>Sumar rendimiento diario en automático</strong> (interés compuesto
                          diario al saldo y registro en Movimientos, 1 vez al día sin duplicar).
                        </span>
                      </label>
                      {autoYield && (
                        <div className="pt-1">
                          <label className="block text-[11px] text-emerald-800/80 dark:text-emerald-200/80 mb-1">
                            Contar rendimiento desde / último abono (opcional)
                          </label>
                          <DatePickerEs
                            value={lastYieldDate}
                            onChange={setLastYieldDate}
                            align="left"
                            placeholder="Hoy (predeterminado)"
                          />
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                            Si eliges una fecha anterior, al guardar y recargar se acreditarán en
                            automático los días transcurridos.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {type === "credit" && (
                <div className="space-y-3">
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      Pon el día exacto de corte de tu tarjeta
                    </p>
                    <p>
                      Regla detectada (<strong>{bankCycleRule.bankLabel}</strong>):{" "}
                      {bankCycleRule.summary} Por regla general CONDUSEF, si la fecha límite de
                      pago cae en fin de semana o festivo bancario, pasa al siguiente día hábil.
                    </p>
                  </div>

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
                        Día exacto corte
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={cutoffDay}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCutoffDay(val);
                          const num = Number(val);
                          if (num >= 1 && num <= 31 && !paymentDayManual) {
                            const sug = suggestPaymentFromCutoff(num, institution, name);
                            setPaymentDay(String(sug.paymentDay));
                          }
                        }}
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
                        onChange={(e) => {
                          setPaymentDay(e.target.value);
                          setPaymentDayManual(true);
                        }}
                        placeholder="24"
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                      />
                    </div>
                  </div>

                  {paymentSuggestion && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 text-[11px] text-sky-800 dark:text-sky-200">
                      <span>
                        Sugerencia {paymentSuggestion.rule.bankLabel} (+20 días naturales):{" "}
                        <strong>día {paymentSuggestion.paymentDay}</strong> (
                        {formatShortDateEs(paymentSuggestion.paymentDate)})
                        {paymentSuggestion.cutoffShiftDirection === "earlier"
                          ? " • corte adelantado a hábil anterior"
                          : paymentSuggestion.cutoffShiftDirection === "later"
                          ? " • corte recorrido a hábil siguiente"
                          : ""}
                        {paymentSuggestion.paymentShifted
                          ? " • pago recorrido a hábil siguiente"
                          : ""}
                      </span>
                      {paymentDay !== String(paymentSuggestion.paymentDay) && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentDay(String(paymentSuggestion.paymentDay));
                            setPaymentDayManual(false);
                          }}
                          className="font-semibold underline shrink-0 cursor-pointer"
                        >
                          Aplicar
                        </button>
                      )}
                    </div>
                  )}

                  <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/25 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs text-indigo-800 dark:text-indigo-200 font-medium">
                        Avisar estado de cuenta (días hábiles tras corte)
                      </label>
                      {statementReadyDays !== "" && (
                        <button
                          type="button"
                          onClick={() => setStatementReadyDays("")}
                          className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 underline cursor-pointer"
                        >
                          Usar auto ({statementBankSuggestion.days}d)
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={statementReadyDays}
                      onChange={(e) => setStatementReadyDays(e.target.value)}
                      placeholder={`Automático (${statementBankSuggestion.bankLabel}: ${statementBankSuggestion.days} días hábiles)`}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-indigo-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                    />
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Para <strong>{statementBankSuggestion.bankLabel}</strong> se sugieren{" "}
                      <strong>{statementBankSuggestion.days} día(s) hábil(es)</strong>. Si hay fin
                      de semana o festivo CNBV, el aviso se recorre automático.
                    </p>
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
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">
                    Color{" "}
                    <span className="font-mono text-[11px] text-slate-400">
                      ({color.toUpperCase()})
                    </span>
                  </label>
                  {detectAutoColor(type, institution, name) && (
                    <button
                      type="button"
                      onClick={() => {
                        const auto = detectAutoColor(type, institution, name);
                        if (auto) {
                          setColor(auto);
                          setColorManual(false);
                        }
                      }}
                      className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Usar color automático
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setColor(c);
                        setColorManual(true);
                      }}
                      className={`w-7 h-7 rounded-full transition cursor-pointer border border-black/10 dark:border-white/15 ${
                        color.toUpperCase() === c.toUpperCase()
                          ? "ring-2 ring-slate-900 dark:ring-white ring-offset-2 ring-offset-white dark:ring-offset-slate-900"
                          : ""
                      }`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                  <label
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                    title="Elegir cualquier color personalizado"
                  >
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => {
                        setColor(e.target.value.toUpperCase());
                        setColorManual(true);
                      }}
                      className="w-4 h-4 rounded-full border-0 p-0 bg-transparent cursor-pointer"
                    />
                    Más colores
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || imageProcessing}
                className="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingId ? "Guardar cambios" : "Guardar cuenta"}
              </button>
            </form>
          </div>
        </div>
      )}

      {showShareModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Compartir CLABEs
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Elige los bancos y cuentas que quieres enviar en un solo mensaje.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Nombre del titular
              </label>
              <input
                type="text"
                value={shareName}
                onChange={(e) => setShareName(e.target.value)}
                placeholder="Daniel Davalos G."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {selectedShareAccounts.length} de {accountsWithAnyClabe.length} seleccionadas
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedShareIds(accountsWithAnyClabe.map((a) => a.id))}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Todas
                  </button>
                  {hasMixedClabeTypes && (
                    <button
                      type="button"
                      onClick={() => setSelectedShareIds(nonCreditWithClabe.map((a) => a.id))}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Solo débito / ahorro
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedShareIds([])}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Ninguna
                  </button>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
                {accountsWithAnyClabe.map((acc) => {
                  const checked = selectedShareIds.includes(acc.id);
                  return (
                    <label
                      key={acc.id}
                      className={`flex items-center gap-3 p-2.5 rounded-2xl border transition cursor-pointer ${
                        checked
                          ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/35"
                          : "bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800 opacity-75 hover:opacity-100"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleShareAccount(acc.id)}
                        className="rounded border-slate-300 dark:border-slate-700 text-emerald-500 focus:ring-emerald-500 shrink-0"
                      />
                      {acc.card_image ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={acc.card_image}
                          alt={acc.name}
                          className="w-10 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
                        />
                      ) : (
                        <div
                          className="w-10 aspect-[86/53] rounded flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${acc.color}25`, color: acc.color }}
                        >
                          {renderIcon(acc.type)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {acc.name}
                          {acc.last4 ? ` ••${acc.last4}` : ""}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {acc.institution ? `${acc.institution} • ` : ""}
                          {TYPE_LABELS[acc.type]}
                        </p>
                        <p className="text-[11px] font-mono text-slate-700 dark:text-slate-300 truncate">
                          {formatClabe(acc.clabe, privacyMode)}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Vista previa del mensaje
                </span>
                {privacyMode && (
                  <span className="text-[10px] text-amber-600 dark:text-amber-300">
                    Al copiar o enviar se incluyen las CLABEs completas
                  </span>
                )}
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 max-h-40 overflow-y-auto">
                {selectedShareAccounts.length > 0 ? (
                  <pre className="whitespace-pre-wrap font-mono text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                    {previewShareText}
                  </pre>
                ) : (
                  <p className="text-xs text-slate-400 text-center py-3">
                    Selecciona al menos una cuenta para generar el mensaje.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={selectedShareAccounts.length === 0}
                onClick={() => handleCopy("share-multi-clabe", realShareText)}
                className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-45 text-slate-900 dark:text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copiedKey === "share-multi-clabe" ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-500" /> Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copiar texto
                  </>
                )}
              </button>
              {selectedShareAccounts.length > 0 ? (
                <a
                  href={bulkWhatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Share2 className="w-4 h-4" /> Enviar por WhatsApp
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="py-3 px-4 rounded-xl bg-emerald-500/40 text-slate-950/60 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 opacity-50 cursor-not-allowed"
                >
                  <Share2 className="w-4 h-4" /> Enviar por WhatsApp
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
