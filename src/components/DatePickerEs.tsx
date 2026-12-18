"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDateEs, getTodayIso, MONTH_NAMES_ES } from "@/lib/format";

interface DatePickerEsProps {
  value: string;
  onChange: (nextIso: string) => void;
  id?: string;
  align?: "left" | "right" | "center";
  placeholder?: string;
}

const WEEKDAYS_MON_FIRST = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];

function parseIsoDateParts(iso: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export default function DatePickerEs({
  value,
  onChange,
  id,
  align = "right",
  placeholder,
}: DatePickerEsProps) {
  const initialParts = parseIsoDateParts(value);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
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

  function handleToggle() {
    if (!open) {
      const parts = parseIsoDateParts(value);
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
    setOpen((prev) => !prev);
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const todayIso = getTodayIso();
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const startOffset = (firstDayOfMonth + 6) % 7; // Monday = 0 ... Sunday = 6
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: Array<number | null> = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(d);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white flex items-center justify-between gap-2 text-sm font-medium focus:outline-none focus:border-emerald-500 cursor-pointer"
      >
        <span className="font-mono tracking-tight">
          {value ? formatDateEs(value) : placeholder || formatDateEs(value)}
        </span>
        <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Seleccionar fecha"
          className={`absolute ${
            align === "left"
              ? "left-0"
              : align === "center"
              ? "left-1/2 -translate-x-1/2"
              : "right-0"
          } mt-2 w-72 max-w-[calc(100vw-3rem)] z-50 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-3.5 space-y-3`}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Mes anterior"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {MONTH_NAMES_ES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Mes siguiente"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS_MON_FIRST.map((dayName) => (
              <div
                key={dayName}
                className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 py-1"
              >
                {dayName}
              </div>
            ))}
            {cells.map((dayNum, idx) => {
              if (dayNum === null) {
                return <div key={`empty-${idx}`} />;
              }
              const cellIso = toIsoDate(viewYear, viewMonth, dayNum);
              const isSelected = cellIso === value;
              const isToday = cellIso === todayIso;

              return (
                <button
                  key={cellIso}
                  type="button"
                  onClick={() => {
                    onChange(cellIso);
                    setOpen(false);
                  }}
                  className={`h-8 w-full rounded-lg text-xs transition cursor-pointer ${
                    isSelected
                      ? "bg-emerald-500 text-slate-950 font-bold"
                      : isToday
                      ? "ring-1 ring-emerald-500/60 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => {
                onChange(todayIso);
                setOpen(false);
              }}
              className="px-2.5 py-1 rounded-lg text-emerald-600 dark:text-emerald-400 font-semibold hover:bg-emerald-500/10 cursor-pointer"
            >
              Hoy ({formatDateEs(todayIso)})
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
