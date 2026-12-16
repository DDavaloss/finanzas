"use client";

import { useState } from "react";
import { X, Loader2, Plus, ArrowUpDown } from "lucide-react";
import { Account, Category, ExternalAccount, TxType } from "@/types/finance";
import { formatMoney, getTodayIso } from "@/lib/format";
import { formatExternalRefLabel, getExternalBankColor } from "@/lib/bank-colors";
import DatePickerEs from "./DatePickerEs";
import AccountSelect from "./AccountSelect";

interface TransactionModalProps {
  accounts: Account[];
  externalAccounts?: ExternalAccount[];
  categories: Category[];
  defaultType?: TxType;
  defaultToAccountId?: string;
  onClose: () => void;
  onSaved: () => void;
  onCategoryCreated?: (cat: Category) => void;
  onExternalAccountCreated?: (ext: ExternalAccount) => void;
}

type MsiDebtMode = "full" | "remaining" | "already_included";

const AFFECT_BALANCE_KEY = "finanzas_affect_balance";

function readAffectBalancePref(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(AFFECT_BALANCE_KEY) !== "0";
  } catch {
    return true;
  }
}

function resolvePairForType(
  accounts: Account[],
  nextType: TxType,
  preferredFrom?: string,
  preferredTo?: string
): { from: string; to: string } {
  if (accounts.length === 0) return { from: "", to: "" };

  if (nextType === "card_payment") {
    const creditAccounts = accounts.filter((a) => a.type === "credit");
    const nonCreditAccounts = accounts.filter((a) => a.type !== "credit");
    const toPool = creditAccounts.length > 0 ? creditAccounts : accounts;
    const fromPool = nonCreditAccounts.length > 0 ? nonCreditAccounts : accounts;

    const to =
      preferredTo && toPool.some((a) => String(a.id) === preferredTo)
        ? preferredTo
        : String(toPool[0].id);

    const validFrom = fromPool.filter((a) => String(a.id) !== to);
    const fallbackFrom = accounts.filter((a) => String(a.id) !== to);
    const fromCandidate = validFrom.length > 0 ? validFrom : fallbackFrom;

    const from =
      preferredFrom && fromCandidate.some((a) => String(a.id) === preferredFrom)
        ? preferredFrom
        : fromCandidate[0]
        ? String(fromCandidate[0].id)
        : "";

    return { from, to };
  }

  const from =
    preferredFrom && accounts.some((a) => String(a.id) === preferredFrom)
      ? preferredFrom
      : String(accounts[0].id);

  const validTo = accounts.filter((a) => String(a.id) !== from);
  const to =
    preferredTo && validTo.some((a) => String(a.id) === preferredTo)
      ? preferredTo
      : validTo[0]
      ? String(validTo[0].id)
      : "";

  return { from, to };
}

export default function TransactionModal({
  accounts,
  externalAccounts = [],
  categories,
  defaultType = "expense",
  defaultToAccountId,
  onClose,
  onSaved,
  onCategoryCreated,
  onExternalAccountCreated,
}: TransactionModalProps) {
  const initialPair = resolvePairForType(accounts, defaultType, undefined, defaultToAccountId);
  const [type, setType] = useState<TxType>(defaultType);
  const [transferMode, setTransferMode] = useState<"internal" | "external">("internal");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState<string>(initialPair.from);
  const [toAccountId, setToAccountId] = useState<string>(initialPair.to);
  const [localExternalAccounts, setLocalExternalAccounts] =
    useState<ExternalAccount[]>(externalAccounts);
  const [externalAccountId, setExternalAccountId] = useState<string>(
    externalAccounts[0] ? String(externalAccounts[0].id) : ""
  );
  const [showNewExt, setShowNewExt] = useState(externalAccounts.length === 0);
  const [extPersonName, setExtPersonName] = useState("");
  const [extBankName, setExtBankName] = useState("");
  const [extClabeRef, setExtClabeRef] = useState("");
  const [extCardRef, setExtCardRef] = useState("");
  const [creatingExt, setCreatingExt] = useState(false);
  const [categoryId, setCategoryId] = useState<string>("");
  const [localCategories, setLocalCategories] = useState<Category[]>(categories);
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);

  const [description, setDescription] = useState("");
  const [merchant, setMerchant] = useState("");
  const [date, setDate] = useState(getTodayIso());
  const [installmentsTotal, setInstallmentsTotal] = useState("1");
  const [installmentsCurrent, setInstallmentsCurrent] = useState("1");
  const [msiDebtMode, setMsiDebtMode] = useState<MsiDebtMode>("full");
  const [affectBalance, setAffectBalance] = useState<boolean>(() =>
    defaultType === "transfer" || defaultType === "card_payment"
      ? true
      : readAffectBalancePref()
  );

  const [isReimbursable, setIsReimbursable] = useState(false);
  const [reimbursementStatus, setReimbursementStatus] = useState<"pending" | "paid">("pending");
  const [reimbursedBy, setReimbursedBy] = useState("");
  const [reimburseToAccountId, setReimburseToAccountId] = useState("");

  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAccount = accounts.find((a) => String(a.id) === accountId);
  const nonCreditAccounts = accounts.filter((a) => a.type !== "credit");
  const creditAccounts = accounts.filter((a) => a.type === "credit");
  const isTwoAccount =
    type === "card_payment" || (type === "transfer" && transferMode === "internal");

  const fromOptions = (() => {
    if (type === "card_payment") {
      const base = nonCreditAccounts.length > 0 ? nonCreditAccounts : accounts;
      const excluded = base.filter((a) => String(a.id) !== toAccountId);
      if (excluded.length > 0) return excluded;
      const fallback = accounts.filter((a) => String(a.id) !== toAccountId);
      return fallback.length > 0 ? fallback : accounts;
    }
    if (type === "transfer") {
      const excluded = accounts.filter((a) => String(a.id) !== toAccountId);
      return excluded.length > 0 ? excluded : accounts;
    }
    return accounts;
  })();

  const toOptions = (() => {
    if (type === "card_payment") {
      const base = creditAccounts.length > 0 ? creditAccounts : accounts;
      const excluded = base.filter((a) => String(a.id) !== accountId);
      return excluded.length > 0 ? excluded : accounts.filter((a) => String(a.id) !== accountId);
    }
    return accounts.filter((a) => String(a.id) !== accountId);
  })();

  function handleFromAccountChange(nextFrom: string) {
    setAccountId(nextFrom);
    if (isTwoAccount && nextFrom === toAccountId) {
      const pool = type === "card_payment" && creditAccounts.length > 0 ? creditAccounts : accounts;
      const nextTo =
        pool.find((a) => String(a.id) !== nextFrom) ||
        accounts.find((a) => String(a.id) !== nextFrom);
      setToAccountId(nextTo ? String(nextTo.id) : "");
    }
  }

  function handleToAccountChange(nextTo: string) {
    setToAccountId(nextTo);
    if (isTwoAccount && nextTo === accountId) {
      const pool =
        type === "card_payment" && nonCreditAccounts.length > 0 ? nonCreditAccounts : accounts;
      const nextFrom =
        pool.find((a) => String(a.id) !== nextTo) ||
        accounts.find((a) => String(a.id) !== nextTo);
      setAccountId(nextFrom ? String(nextFrom.id) : "");
    }
  }

  function handleSwapAccounts() {
    if (!accountId || !toAccountId || accountId === toAccountId) return;
    const prevFrom = accountId;
    setAccountId(toAccountId);
    setToAccountId(prevFrom);
  }

  const filteredCategories = localCategories.filter(
    (c) => c.type === (type === "income" ? "income" : "expense")
  );

  const totalMonths = Number(installmentsTotal) || 1;
  const currentMonth = Math.min(totalMonths, Math.max(1, Number(installmentsCurrent) || 1));
  const totalAmountCents = Math.round((Number(amount) || 0) * 100);
  const monthlyPaymentCents =
    totalMonths > 1 ? Math.round(totalAmountCents / totalMonths) : totalAmountCents;
  const remainingCount = totalMonths - currentMonth + 1;
  const remainingAmountCents =
    totalMonths > 1
      ? Math.round((totalAmountCents * remainingCount) / totalMonths)
      : totalAmountCents;

  async function handleCreateCategory() {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    setCreatingCat(true);
    setError(null);
    try {
      const catType = type === "income" ? "income" : "expense";
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          type: catType,
          color: catType === "income" ? "#10b981" : "#6366f1",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo crear la categoría.");
      } else if (data.category) {
        setLocalCategories((prev) => [...prev, data.category]);
        setCategoryId(String(data.category.id));
        setNewCatName("");
        setShowNewCat(false);
        onCategoryCreated?.(data.category);
      }
    } finally {
      setCreatingCat(false);
    }
  }

  async function handleCreateExternalAccount() {
    setCreatingExt(true);
    setError(null);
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
        setError(data.error || "No se pudo guardar la cuenta externa.");
      } else if (data.externalAccount) {
        setLocalExternalAccounts((prev) => [...prev, data.externalAccount]);
        setExternalAccountId(String(data.externalAccount.id));
        setExtPersonName("");
        setExtBankName("");
        setExtClabeRef("");
        setExtCardRef("");
        setShowNewExt(false);
        onExternalAccountCreated?.(data.externalAccount);
      }
    } finally {
      setCreatingExt(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (isTwoAccount && (!accountId || !toAccountId || accountId === toAccountId)) {
      setError("Selecciona cuentas de origen y destino distintas.");
      return;
    }
    if (type === "transfer" && transferMode === "external" && !externalAccountId) {
      setError("Selecciona o guarda una cuenta externa de destino.");
      return;
    }
    setLoading(true);
    try {
      const isMsi = type === "expense" && selectedAccount?.type === "credit" && totalMonths > 1;
      const isExternalTransfer = type === "transfer" && transferMode === "external";
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          amount,
          accountId: Number(accountId),
          toAccountId:
            type === "card_payment" || (type === "transfer" && transferMode === "internal")
              ? Number(toAccountId)
              : null,
          externalAccountId: isExternalTransfer ? Number(externalAccountId) : null,
          categoryId:
            type === "expense" || type === "income"
              ? categoryId
                ? Number(categoryId)
                : null
              : null,
          description,
          merchant,
          date,
          installmentsTotal: isMsi ? totalMonths : 1,
          installmentsCurrent: isMsi ? currentMonth : 1,
          msiDebtMode: isMsi && affectBalance ? msiDebtMode : "already_included",
          affectBalance,
          isReimbursable:
            (type === "expense" || type === "income") && isReimbursable,
          reimbursementStatus:
            type === "expense" && isReimbursable
              ? reimbursementStatus
              : type === "income" && isReimbursable
              ? "paid"
              : "none",
          reimbursedBy: isReimbursable ? reimbursedBy : "",
          reimburseToAccountId:
            type === "expense" &&
            isReimbursable &&
            reimbursementStatus === "paid" &&
            reimburseToAccountId
              ? Number(reimburseToAccountId)
              : null,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo guardar el movimiento.");
        setLoading(false);
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError("Error de conexión.");
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Nuevo movimiento
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {accounts.length === 0 ? (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 text-sm">
            Primero agrega al menos una cuenta o tarjeta en la pestaña{" "}
            <strong>Cuentas</strong>.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Type selector */}
            <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800">
              {(
                [
                  ["expense", "Gasto"],
                  ["income", "Ingreso"],
                  ["card_payment", "Pago TDC"],
                  ["transfer", "Traspaso"],
                ] as Array<[TxType, string]>
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    const nextPair = resolvePairForType(accounts, val, accountId, toAccountId);
                    setType(val);
                    setAccountId(nextPair.from);
                    setToAccountId(nextPair.to);
                    setCategoryId("");
                    setIsReimbursable(false);
                    setAffectBalance(
                      val === "transfer" || val === "card_payment"
                        ? true
                        : readAffectBalancePref()
                    );
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    type === val
                      ? val === "expense"
                        ? "bg-rose-500 text-white"
                        : val === "income"
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-sky-500 text-slate-950"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-sm">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Monto ({selectedAccount?.currency || "MXN"})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  inputMode="decimal"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-lg font-semibold focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Fecha
                </label>
                <DatePickerEs value={date} onChange={setDate} />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                {type === "card_payment" || type === "transfer"
                  ? "Cuenta de origen"
                  : "Cuenta o tarjeta"}
              </label>
              <AccountSelect
                accounts={fromOptions}
                value={accountId}
                onChange={handleFromAccountChange}
                placeholder="Seleccionar cuenta..."
              />
            </div>

            {type === "transfer" && (
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTransferMode("internal")}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    transferMode === "internal"
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  Entre mis cuentas
                </button>
                <button
                  type="button"
                  onClick={() => setTransferMode("external")}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    transferMode === "external"
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  A cuenta externa
                </button>
              </div>
            )}

            {(type === "card_payment" ||
              (type === "transfer" && transferMode === "internal")) && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">
                    {type === "card_payment" ? "Tarjeta a pagar" : "Cuenta de destino"}
                  </label>
                  {type === "transfer" && accountId && toAccountId && accountId !== toAccountId && (
                    <button
                      type="button"
                      onClick={handleSwapAccounts}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <ArrowUpDown className="w-3 h-3" /> Intercambiar
                    </button>
                  )}
                </div>
                <AccountSelect
                  accounts={toOptions}
                  value={toAccountId}
                  onChange={handleToAccountChange}
                  placeholder={
                    type === "card_payment"
                      ? "Seleccionar tarjeta a pagar..."
                      : "Seleccionar cuenta destino..."
                  }
                />
              </div>
            )}

            {type === "transfer" && transferMode === "external" && (
              <div className="space-y-2.5 p-3.5 rounded-2xl bg-sky-50/70 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-sky-900 dark:text-sky-200">
                    Cuenta externa destino
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewExt(!showNewExt)}
                    className="text-xs text-sky-700 dark:text-sky-300 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />{" "}
                    {showNewExt ? "Cerrar formulario" : "Nueva cuenta externa"}
                  </button>
                </div>

                {localExternalAccounts.length > 0 && (
                  <div className="space-y-2">
                    <select
                      value={externalAccountId}
                      onChange={(e) => setExternalAccountId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="">Selecciona destinatario...</option>
                      {localExternalAccounts.map((ext) => {
                        const refLabel = formatExternalRefLabel({
                          clabeRef: ext.clabe_ref,
                          cardRef: ext.card_ref,
                          refType: ext.ref_type,
                          last3: ext.last3,
                        });
                        return (
                          <option key={ext.id} value={ext.id}>
                            {ext.person_name} — {ext.bank_name}
                            {refLabel ? ` (${refLabel})` : ""}
                          </option>
                        );
                      })}
                    </select>
                    {(() => {
                      const chosenExt = localExternalAccounts.find(
                        (e) => String(e.id) === externalAccountId
                      );
                      if (!chosenExt) return null;
                      const extColor = getExternalBankColor(chosenExt.bank_name, chosenExt.color);
                      const primaryRef = formatExternalRefLabel({
                        clabeRef: chosenExt.clabe_ref,
                        cardRef: chosenExt.card_ref,
                        refType: chosenExt.ref_type,
                        last3: chosenExt.last3,
                      });
                      return (
                        <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <span
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                            style={{ backgroundColor: extColor }}
                          >
                            {chosenExt.person_name.trim().charAt(0).toUpperCase() || "?"}
                          </span>
                          <div className="min-w-0 text-xs">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {chosenExt.person_name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              <span className="font-semibold" style={{ color: extColor }}>
                                {chosenExt.bank_name}
                              </span>
                              {primaryRef ? ` • ${primaryRef}` : ""}
                              {chosenExt.clabe_ref && chosenExt.card_ref
                                ? ` • Tarjeta **${chosenExt.card_ref}`
                                : ""}
                            </p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {showNewExt && (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={extPersonName}
                        onChange={(e) => setExtPersonName(e.target.value)}
                        placeholder="Nombre de la persona"
                        maxLength={80}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                      <div className="relative flex items-center">
                        <span
                          className="w-3 h-3 rounded-full absolute left-2.5 border border-black/10 dark:border-white/20"
                          style={{ backgroundColor: getExternalBankColor(extBankName) }}
                        />
                        <input
                          type="text"
                          value={extBankName}
                          onChange={(e) => setExtBankName(e.target.value)}
                          placeholder="Banco (ej. Banamex, BBVA, Nu)"
                          maxLength={60}
                          className="w-full pl-7 pr-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        inputMode="text"
                        maxLength={22}
                        value={extClabeRef}
                        onChange={(e) =>
                          setExtClabeRef(e.target.value.replace(/[^0-9/]/g, "").slice(0, 22))
                        }
                        placeholder="CLABE (ej. 299 o 7013/086)"
                        className="col-span-5 px-2.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        inputMode="text"
                        maxLength={22}
                        value={extCardRef}
                        onChange={(e) =>
                          setExtCardRef(e.target.value.replace(/[^0-9/]/g, "").slice(0, 22))
                        }
                        placeholder="Tarjeta (opcional)"
                        className="col-span-4 px-2.5 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={handleCreateExternalAccount}
                        disabled={creatingExt}
                        className="col-span-3 px-2.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {creatingExt ? "..." : "Guardar"}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Pon CLABE, Tarjeta o ambas (si pones ambas, se prioriza la CLABE).
                    </p>
                  </div>
                )}
              </div>
            )}

            {(type === "expense" || type === "income") && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">
                    Categoría
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewCat(!showNewCat)}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Nueva categoría
                  </button>
                </div>

                {showNewCat && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Nombre de categoría..."
                      maxLength={40}
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-sm text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCategory}
                      disabled={creatingCat || !newCatName.trim()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {creatingCat ? "..." : "Crear"}
                    </button>
                  </div>
                )}

                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Sin categoría</option>
                  {filteredCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Descripción
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  type === "card_payment"
                    ? "Pago mensual tarjeta"
                    : type === "income"
                    ? "Ej. Quincena"
                    : "Ej. Totalplay, CFE, Súper, Gasolina..."
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Comercio (opcional)
                </label>
                <input
                  type="text"
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="Ej. Costco, Amazon, CFE..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {type === "expense" && selectedAccount?.type === "credit" && (
                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Plazo (MSI)
                  </label>
                  <select
                    value={installmentsTotal}
                    onChange={(e) => {
                      const nextTotal = Number(e.target.value);
                      setInstallmentsTotal(e.target.value);
                      if (Number(installmentsCurrent) > nextTotal) {
                        setInstallmentsCurrent("1");
                        setMsiDebtMode("full");
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  >
                    {[1, 3, 6, 9, 12, 15, 18, 24, 36, 48].map((m) => (
                      <option key={m} value={m}>
                        {m === 1 ? "1 pago (contado)" : `${m} meses`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {type === "expense" && selectedAccount?.type === "credit" && totalMonths > 1 && (
              <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/25 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-indigo-700 dark:text-indigo-300 font-medium mb-1">
                      Mes actual
                    </label>
                    <select
                      value={currentMonth}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setInstallmentsCurrent(String(val));
                        setMsiDebtMode(val > 1 ? "already_included" : "full");
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                    >
                      {Array.from({ length: totalMonths }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          Mes {m} de {totalMonths}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-indigo-700 dark:text-indigo-300 font-medium mb-1">
                      ¿Cómo afecta la deuda de tu tarjeta?
                    </label>
                    {affectBalance ? (
                      <select
                        value={msiDebtMode}
                        onChange={(e) => setMsiDebtMode(e.target.value as MsiDebtMode)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                      >
                        <option value="already_included">
                          Ya incluido en deuda actual (no volver a sumar)
                        </option>
                        <option value="remaining">
                          Sumar solo los meses pendientes a la deuda
                        </option>
                        <option value="full">
                          Sumar el total de la compra a la deuda
                        </option>
                      </select>
                    ) : (
                      <p className="px-3 py-2 rounded-xl bg-white/70 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                        Solo historial: no sumará deuda ni afectará patrimonio.
                      </p>
                    )}
                  </div>
                </div>

                {totalAmountCents > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-indigo-200 dark:border-indigo-500/20 text-[11px]">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Mensualidad</span>
                      <span className="text-indigo-700 dark:text-indigo-200 font-mono font-semibold">
                        {formatMoney(monthlyPaymentCents, selectedAccount.currency)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Pagos restantes
                      </span>
                      <span className="text-indigo-700 dark:text-indigo-200 font-mono font-semibold">
                        {remainingCount} de {totalMonths}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Saldo pendiente
                      </span>
                      <span className="text-indigo-700 dark:text-indigo-200 font-mono font-semibold">
                        {formatMoney(remainingAmountCents, selectedAccount.currency)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Affect account balance & net worth option */}
            <div
              className={`p-3.5 rounded-2xl border transition ${
                affectBalance
                  ? "bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25"
                  : "bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/25"
              }`}
            >
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={affectBalance}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAffectBalance(next);
                    if (type === "expense" || type === "income") {
                      try {
                        localStorage.setItem(AFFECT_BALANCE_KEY, next ? "1" : "0");
                      } catch {
                        // Ignore storage errors
                      }
                    }
                  }}
                  className="mt-0.5 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-emerald-500 focus:ring-emerald-500"
                />
                <div>
                  <span
                    className={`text-xs font-semibold block ${
                      affectBalance
                        ? "text-emerald-900 dark:text-emerald-200"
                        : "text-sky-900 dark:text-sky-200"
                    }`}
                  >
                    Descontar / actualizar saldo de la cuenta y patrimonio
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 block mt-0.5">
                    {!affectBalance
                      ? "Solo historial y categorías: no cambia el saldo, la deuda ni el Patrimonio Neto (ideal si capturas movimientos de tu estado de cuenta)."
                      : type === "expense" && selectedAccount?.type === "credit"
                      ? "Sumará este gasto a la deuda actual de tu tarjeta y restará del Patrimonio Neto."
                      : type === "expense"
                      ? "Descontará este gasto del saldo disponible de tu cuenta y del Patrimonio Neto."
                      : type === "income"
                      ? "Sumará este ingreso al saldo de tu cuenta y al Patrimonio Neto."
                      : type === "card_payment"
                      ? "Restará de la cuenta origen y bajará la deuda de la tarjeta destino."
                      : "Moverá el saldo de la cuenta origen hacia la cuenta destino."}
                  </span>
                </div>
              </label>
            </div>

            {/* Reimbursable / Por fuera option */}
            {type === "expense" && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isReimbursable}
                    onChange={(e) => setIsReimbursable(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-amber-500 focus:ring-amber-500"
                  />
                  <div>
                    <span className="text-xs font-semibold text-amber-800 dark:text-amber-200 block">
                      Gasto por fuera / De terceros (me lo transfieren)
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 block">
                      Se carga a tu tarjeta, pero no infla tus gastos personales.
                    </span>
                  </div>
                </label>

                {isReimbursable && (
                  <div className="space-y-3 pt-2 border-t border-amber-200 dark:border-amber-500/20">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-700 dark:text-slate-300 mb-1">
                          ¿Quién lo paga?
                        </label>
                        <input
                          type="text"
                          value={reimbursedBy}
                          onChange={(e) => setReimbursedBy(e.target.value)}
                          placeholder="Ej. Casa, Papá, Mamá..."
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-700 dark:text-slate-300 mb-1">
                          Estado
                        </label>
                        <select
                          value={reimbursementStatus}
                          onChange={(e) =>
                            setReimbursementStatus(e.target.value as "pending" | "paid")
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                        >
                          <option value="pending">Pendiente (por cobrar)</option>
                          <option value="paid">Ya me transfirieron</option>
                        </select>
                      </div>
                    </div>

                    {reimbursementStatus === "paid" && (
                      <div>
                        <label className="block text-[11px] text-slate-700 dark:text-slate-300 mb-1">
                          ¿A qué cuenta te transfirieron?
                        </label>
                        <AccountSelect
                          accounts={nonCreditAccounts}
                          value={reimburseToAccountId}
                          onChange={setReimburseToAccountId}
                          emptyOptionLabel="Solo marcar pagado (sin mover saldo)"
                          compact
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {type === "income" && (
              <div className="p-3.5 rounded-2xl bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/25 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isReimbursable}
                    onChange={(e) => setIsReimbursable(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-teal-500 focus:ring-teal-500"
                  />
                  <div>
                    <span className="text-xs font-semibold text-teal-800 dark:text-teal-200 block">
                      Es reembolso de un gasto por fuera (no contar como ingreso propio)
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 block">
                      Suma el dinero a tu cuenta sin inflar tus ingresos personales del mes.
                    </span>
                  </div>
                </label>

                {isReimbursable && (
                  <input
                    type="text"
                    value={reimbursedBy}
                    onChange={(e) => setReimbursedBy(e.target.value)}
                    placeholder="¿Quién transfirió? (opcional)"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                  />
                )}
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Notas (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalles adicionales..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Guardar movimiento
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
