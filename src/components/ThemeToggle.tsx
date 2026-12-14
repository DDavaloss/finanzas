"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "finanzas_theme";
const CHANGE_EVENT = "finanzas-theme-change";

function readPreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    // Ignore storage access errors
  }
  return "system";
}

function applyTheme(pref: ThemePreference) {
  if (typeof window === "undefined") return;
  const isDark =
    pref === "dark" ||
    (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";

  const color = isDark ? "#090d16" : "#f8fafc";
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((meta) => {
    meta.setAttribute("content", color);
  });
}

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onMediaChange = () => {
    applyTheme(readPreference());
    onStoreChange();
  };
  const onCustomOrStorage = () => {
    applyTheme(readPreference());
    onStoreChange();
  };

  window.addEventListener(CHANGE_EVENT, onCustomOrStorage);
  window.addEventListener("storage", onCustomOrStorage);
  media.addEventListener("change", onMediaChange);

  return () => {
    window.removeEventListener(CHANGE_EVENT, onCustomOrStorage);
    window.removeEventListener("storage", onCustomOrStorage);
    media.removeEventListener("change", onMediaChange);
  };
}

export function setThemePreference(pref: ThemePreference) {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Ignore storage errors
  }
  applyTheme(pref);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

interface ThemeToggleProps {
  variant?: "compact" | "segmented";
}

export default function ThemeToggle({ variant = "segmented" }: ThemeToggleProps) {
  const pref = useSyncExternalStore(subscribe, readPreference, () => "system");

  if (variant === "compact") {
    const nextPref: ThemePreference =
      pref === "system" ? "light" : pref === "light" ? "dark" : "system";
    const label =
      pref === "system"
        ? "Tema: Automático (cambiar a Día)"
        : pref === "light"
        ? "Tema: Día (cambiar a Noche)"
        : "Tema: Noche (cambiar a Automático)";

    return (
      <button
        type="button"
        onClick={() => setThemePreference(nextPref)}
        title={label}
        aria-label={label}
        className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
      >
        {pref === "system" ? (
          <Monitor className="w-4 h-4" />
        ) : pref === "light" ? (
          <Sun className="w-4 h-4 text-amber-500" />
        ) : (
          <Moon className="w-4 h-4 text-indigo-400" />
        )}
      </button>
    );
  }

  const options: Array<{ key: ThemePreference; label: string; icon: React.ReactNode }> = [
    { key: "system", label: "Auto", icon: <Monitor className="w-3.5 h-3.5" /> },
    { key: "light", label: "Día", icon: <Sun className="w-3.5 h-3.5" /> },
    { key: "dark", label: "Noche", icon: <Moon className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      role="group"
      aria-label="Seleccionar tema"
      className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-900 border border-slate-300/80 dark:border-slate-800"
    >
      {options.map((opt) => {
        const active = pref === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => setThemePreference(opt.key)}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              active
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
