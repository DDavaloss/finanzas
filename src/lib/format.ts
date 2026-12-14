export const MONTH_NAMES_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export function formatMoney(cents: number, currency = "MXN"): string {
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat("es-MX", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${new Intl.NumberFormat("es-MX", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)} ${currency}`;
  }
}

export function calculateYieldCents(
  balanceCents: number,
  annualRatePercent: number
): { dailyCents: number; monthlyCents: number; annualCents: number } {
  if (!annualRatePercent || annualRatePercent <= 0 || balanceCents <= 0) {
    return { dailyCents: 0, monthlyCents: 0, annualCents: 0 };
  }
  const rate = annualRatePercent / 100;
  return {
    dailyCents: Math.round((balanceCents * rate) / 365),
    monthlyCents: Math.round((balanceCents * rate) / 12),
    annualCents: Math.round(balanceCents * rate),
  };
}

export function getDaysUntilDayOfMonth(dayOfMonth: number, now = new Date()): number {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const clampedThis = Math.min(dayOfMonth, daysInThisMonth);
  let target = new Date(now.getFullYear(), now.getMonth(), clampedThis);

  if (target < todayMidnight) {
    const daysInNextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
    const clampedNext = Math.min(dayOfMonth, daysInNextMonth);
    target = new Date(now.getFullYear(), now.getMonth() + 1, clampedNext);
  }

  return Math.round((target.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

export function parseMoneyToCents(value: string | number): number | null {
  const num = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthPrefix(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
