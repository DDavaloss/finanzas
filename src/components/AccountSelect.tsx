"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Coins,
  CreditCard,
  Landmark,
  PiggyBank,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Account, AccountType } from "@/types/finance";

interface AccountSelectProps {
  accounts: Account[];
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  emptyOptionLabel?: string;
  compact?: boolean;
}

function renderAccountTypeIcon(type: AccountType) {
  switch (type) {
    case "credit":
      return <CreditCard className="w-3.5 h-3.5" />;
    case "debit":
      return <Landmark className="w-3.5 h-3.5" />;
    case "cash":
      return <Wallet className="w-3.5 h-3.5" />;
    case "savings":
      return <PiggyBank className="w-3.5 h-3.5" />;
    case "investment":
      return <TrendingUp className="w-3.5 h-3.5" />;
    case "crypto":
      return <Coins className="w-3.5 h-3.5" />;
  }
}

function AccountVisual({ account }: { account: Account }) {
  if (account.card_image) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={account.card_image}
        alt={account.name}
        className="w-10 aspect-[86/53] rounded object-cover shadow-sm border border-black/10 dark:border-white/15 shrink-0"
      />
    );
  }
  return (
    <span
      className="w-10 aspect-[86/53] rounded flex items-center justify-center shrink-0"
      style={{ backgroundColor: `${account.color}25`, color: account.color }}
    >
      {renderAccountTypeIcon(account.type)}
    </span>
  );
}

export default function AccountSelect({
  accounts,
  value,
  onChange,
  placeholder = "Seleccionar cuenta",
  emptyOptionLabel,
  compact = false,
}: AccountSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    function handleMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const selected = accounts.find((a) => String(a.id) === value);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white flex items-center justify-between gap-2 focus:outline-none focus:border-emerald-500 cursor-pointer text-left ${
          compact ? "px-3 py-2 text-xs" : "px-3.5 py-2 text-sm"
        }`}
      >
        {selected ? (
          <span className="flex items-center gap-2.5 min-w-0 flex-1">
            <AccountVisual account={selected} />
            <span className="truncate font-medium">
              {selected.name}
              {selected.last4 ? ` (••${selected.last4})` : ""} — {selected.currency}
            </span>
          </span>
        ) : (
          <span className="truncate text-slate-500 dark:text-slate-400">
            {value === "" && emptyOptionLabel ? emptyOptionLabel : placeholder}
          </span>
        )}
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-50 max-h-64 overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-1.5 space-y-0.5"
        >
          {emptyOptionLabel && (
            <button
              type="button"
              role="option"
              aria-selected={value === ""}
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                compact ? "text-xs" : "text-sm"
              } ${
                value === ""
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold"
                  : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <span className="truncate">{emptyOptionLabel}</span>
              {value === "" && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
            </button>
          )}

          {accounts.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500 text-center">
              Sin cuentas disponibles
            </div>
          ) : (
            accounts.map((acc) => {
              const isSelected = String(acc.id) === value;
              return (
                <button
                  key={acc.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(String(acc.id));
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                    compact ? "text-xs" : "text-sm"
                  } ${
                    isSelected
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold"
                      : "text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0 flex-1">
                    <AccountVisual account={acc} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        {acc.name}
                        {acc.last4 ? (
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 ml-1">
                            ••{acc.last4}
                          </span>
                        ) : null}
                      </span>
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {acc.institution ? `${acc.institution} • ` : ""}
                        {acc.currency}
                      </span>
                    </span>
                  </span>
                  {isSelected && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
