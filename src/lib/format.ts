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

export function formatMoney(
  cents: number,
  currency = "MXN",
  hidden = false,
  visibleDigits = 2
): string {
  if (hidden) {
    const digits = Math.min(5, Math.max(2, Math.floor(visibleDigits)));
    const absCents = Math.abs(Math.round(cents));
    const centsStr = String(absCents % 100).padStart(2, "0");
    const intStr = String(Math.floor(absCents / 100));
    const intDigitsToShow = digits - 2;
    const shownInt = intDigitsToShow > 0 ? intStr.slice(-intDigitsToShow) : "";
    const maskDots = "••••".slice(0, Math.max(2, 4 - Math.max(0, intDigitsToShow - 1)));
    const sign = cents < 0 ? "-" : "";
    if (currency === "MXN") {
      return `${sign}$${maskDots}${shownInt}.${centsStr}`;
    }
    return `${sign}${maskDots}${shownInt}.${centsStr} ${currency}`;
  }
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

export function formatClabe(clabe: string, hidden = false): string {
  const digits = clabe.replace(/\D/g, "");
  if (hidden) {
    if (digits.length >= 4) {
      const last4 = digits.slice(-4);
      return `•••• •••• •••• ••${last4.slice(0, 2)} ${last4.slice(2)}`;
    }
    return "••••";
  }
  return digits.replace(/(\d{4})(\d{4})(\d{4})(\d{4})(\d{2})/, "$1 $2 $3 $4 $5");
}

export function maskSensitiveText(value: string, hidden = false): string {
  return hidden ? "••••••" : value;
}

export function formatDateEs(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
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
