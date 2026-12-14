"use client";

import { Eye, EyeOff } from "lucide-react";
import { togglePrivacyMode, usePrivacyMode } from "@/lib/privacy";

interface PrivacyToggleProps {
  variant?: "compact" | "full";
}

export default function PrivacyToggle({ variant = "compact" }: PrivacyToggleProps) {
  const hidden = usePrivacyMode();
  const label = hidden ? "Desactivar modo privacidad" : "Activar modo privacidad";

  if (variant === "compact") {
    return (
      <button
        type="button"
        onClick={togglePrivacyMode}
        title={label}
        aria-label={label}
        aria-pressed={hidden}
        className={`p-2 rounded-xl border transition cursor-pointer ${
          hidden
            ? "bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300"
            : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        }`}
      >
        {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={togglePrivacyMode}
      aria-pressed={hidden}
      className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
        hidden
          ? "bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300"
          : "bg-slate-100 dark:bg-slate-900 border-slate-300/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
      }`}
    >
      <span className="inline-flex items-center gap-2">
        {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        {hidden ? "Modo privacidad: ON" : "Ocultar montos"}
      </span>
      <span
        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
          hidden
            ? "bg-amber-500/25 text-amber-800 dark:text-amber-200"
            : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
        }`}
      >
        {hidden ? "ON" : "OFF"}
      </span>
    </button>
  );
}
