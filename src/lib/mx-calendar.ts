const WEEKDAYS_SHORT_ES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTHS_SHORT_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function getNthWeekdayOfMonth(
  year: number,
  monthIndex0: number,
  weekday0Sun: number,
  nth: number
): Date {
  const firstDay = new Date(year, monthIndex0, 1);
  const firstWeekday = firstDay.getDay();
  const offset = (weekday0Sun - firstWeekday + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return new Date(year, monthIndex0, day);
}

function sameLocalDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isMexicanBankHoliday(date: Date): boolean {
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();

  // Fixed CNBV banking holidays
  if (
    (m === 0 && d === 1) || // Año Nuevo
    (m === 4 && d === 1) || // Día del Trabajo
    (m === 8 && d === 16) || // Independencia
    (m === 10 && d === 2) || // Día de Muertos (CNBV)
    (m === 11 && d === 12) || // Día del Empleado Bancario (CNBV)
    (m === 11 && d === 25) // Navidad
  ) {
    return true;
  }

  // Floating Monday holidays
  const constDay = getNthWeekdayOfMonth(y, 1, 1, 1); // 1er lunes de feb
  const juarezDay = getNthWeekdayOfMonth(y, 2, 1, 3); // 3er lunes de mar
  const revDay = getNthWeekdayOfMonth(y, 10, 1, 3); // 3er lunes de nov
  if (sameLocalDate(date, constDay) || sameLocalDate(date, juarezDay) || sameLocalDate(date, revDay)) {
    return true;
  }

  // Holy Week: Jueves y Viernes Santo (CNBV)
  const easter = getEasterSunday(y);
  const holyThursday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 3);
  const goodFriday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2);
  if (sameLocalDate(date, holyThursday) || sameLocalDate(date, goodFriday)) {
    return true;
  }

  return false;
}

export function isBankingBusinessDay(date: Date): boolean {
  const dow = date.getDay();
  return dow !== 0 && dow !== 6 && !isMexicanBankHoliday(date);
}

export function nextBankingBusinessDay(date: Date): { date: Date; shifted: boolean } {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const d = new Date(start.getTime());
  while (!isBankingBusinessDay(d)) {
    d.setDate(d.getDate() + 1);
  }
  return { date: d, shifted: d.getTime() !== start.getTime() };
}

export function formatShortDateEs(date: Date): string {
  return `${WEEKDAYS_SHORT_ES[date.getDay()]} ${date.getDate()} ${MONTHS_SHORT_ES[date.getMonth()]}`;
}

function getEffectiveDayForMonth(year: number, monthIndex0: number, dayOfMonth: number) {
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const clamped = Math.min(Math.max(1, dayOfMonth), daysInMonth);
  return nextBankingBusinessDay(new Date(year, monthIndex0, clamped));
}

export function suggestPaymentFromCutoff(cutoffDay: number, now = new Date()) {
  const effectiveCutoff = getEffectiveDayForMonth(now.getFullYear(), now.getMonth(), cutoffDay);
  const rawPay = new Date(
    effectiveCutoff.date.getFullYear(),
    effectiveCutoff.date.getMonth(),
    effectiveCutoff.date.getDate() + 20
  );
  const effectivePay = nextBankingBusinessDay(rawPay);

  return {
    paymentDay: effectivePay.date.getDate(),
    cutoffDate: effectiveCutoff.date,
    paymentDate: effectivePay.date,
    cutoffShifted: effectiveCutoff.shifted,
    paymentShifted: effectivePay.shifted,
  };
}

function getNextEffectiveDate(dayOfMonth: number, todayMidnight: Date) {
  const thisMonth = getEffectiveDayForMonth(
    todayMidnight.getFullYear(),
    todayMidnight.getMonth(),
    dayOfMonth
  );
  if (thisMonth.date >= todayMidnight) {
    return thisMonth;
  }
  return getEffectiveDayForMonth(
    todayMidnight.getFullYear(),
    todayMidnight.getMonth() + 1,
    dayOfMonth
  );
}

function getPreviousEffectiveDate(dayOfMonth: number, todayMidnight: Date) {
  const thisMonth = getEffectiveDayForMonth(
    todayMidnight.getFullYear(),
    todayMidnight.getMonth(),
    dayOfMonth
  );
  if (thisMonth.date <= todayMidnight) {
    return thisMonth;
  }
  return getEffectiveDayForMonth(
    todayMidnight.getFullYear(),
    todayMidnight.getMonth() - 1,
    dayOfMonth
  );
}

export function getNextCardCycleInfo(
  cutoffDay: number | null,
  paymentDay: number | null,
  now = new Date()
) {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msPerDay = 1000 * 60 * 60 * 24;

  const cutoffNext = cutoffDay ? getNextEffectiveDate(cutoffDay, todayMidnight) : null;
  const daysToCutoff = cutoffNext
    ? Math.round((cutoffNext.date.getTime() - todayMidnight.getTime()) / msPerDay)
    : null;

  const paymentNext = paymentDay ? getNextEffectiveDate(paymentDay, todayMidnight) : null;
  const daysToPayment = paymentNext
    ? Math.round((paymentNext.date.getTime() - todayMidnight.getTime()) / msPerDay)
    : null;

  let purchaseTip: { tone: "ideal" | "wait" | "info"; text: string } | null = null;
  if (cutoffDay && cutoffNext && daysToCutoff !== null) {
    const prevCutoff = getPreviousEffectiveDate(cutoffDay, todayMidnight);
    const daysSinceLastCutoff = Math.round(
      (todayMidnight.getTime() - prevCutoff.date.getTime()) / msPerDay
    );

    if (daysSinceLastCutoff >= 1 && daysSinceLastCutoff <= 5) {
      purchaseTip = {
        tone: "ideal",
        text: "Momento ideal: tu tarjeta acaba de cortar. Una compra grande hoy te dará casi 50 días para pagarla sin intereses.",
      };
    } else if (daysToCutoff >= 0 && daysToCutoff <= 5) {
      purchaseTip = {
        tone: "wait",
        text: `Tu tarjeta corta ${
          daysToCutoff === 0 ? "hoy" : `en ${daysToCutoff} días`
        } (${formatShortDateEs(cutoffNext.date)}). Si planeas una compra grande, espérate al día siguiente del corte para tener casi 50 días para pagarla.`,
      };
    } else {
      purchaseTip = {
        tone: "info",
        text: `Tip de compra grande: hazla justo después de tu corte (día ${cutoffDay}) para aprovechar hasta ~50 días sin intereses.`,
      };
    }
  }

  return {
    cutoffDate: cutoffNext?.date ?? null,
    daysToCutoff,
    cutoffShifted: cutoffNext?.shifted ?? false,
    paymentDate: paymentNext?.date ?? null,
    daysToPayment,
    paymentShifted: paymentNext?.shifted ?? false,
    purchaseTip,
  };
}
