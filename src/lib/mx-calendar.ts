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

export function previousBankingBusinessDay(date: Date): { date: Date; shifted: boolean } {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const d = new Date(start.getTime());
  while (!isBankingBusinessDay(d)) {
    d.setDate(d.getDate() - 1);
  }
  return { date: d, shifted: d.getTime() !== start.getTime() };
}

export type CutoffNonBusinessRule = "previous" | "fixed" | "next";
export type PaymentAnchor = "base_cutoff" | "effective_cutoff";

export interface BankCycleRule {
  bankLabel: string;
  cutoffRule: CutoffNonBusinessRule;
  paymentAnchor: PaymentAnchor;
  paymentDays: number;
  summary: string;
}

const BANK_CYCLE_RULES: Array<{ pattern: RegExp; rule: BankCycleRule }> = [
  {
    pattern: /\b(banamex|citibanamex|costco)\b/i,
    rule: {
      bankLabel: "Banamex (Costco)",
      cutoffRule: "previous",
      paymentAnchor: "base_cutoff",
      paymentDays: 20,
      summary:
        "Corte inhábil se adelanta al día hábil anterior (viernes); el pago (+20 días naturales) se calcula fijo sobre el día de corte base y pasa al siguiente hábil si cae en inhábil.",
    },
  },
  {
    pattern: /\bbanorte\b/i,
    rule: {
      bankLabel: "Banorte",
      cutoffRule: "previous",
      paymentAnchor: "effective_cutoff",
      paymentDays: 20,
      summary:
        "Corte inhábil se adelanta al día hábil anterior; el pago (+20 días naturales) cuenta desde la fecha real de corte y pasa al siguiente hábil si cae en inhábil.",
    },
  },
  {
    pattern: /\b(openbank|open)\b/i,
    rule: {
      bankLabel: "Openbank",
      cutoffRule: "next",
      paymentAnchor: "effective_cutoff",
      paymentDays: 20,
      summary:
        "Corte inhábil puede recorrerse al siguiente día hábil; el pago (+20 días naturales) cuenta desde la fecha real de corte y pasa al siguiente hábil si cae en inhábil.",
    },
  },
  {
    pattern: /\bsantander\b/i,
    rule: {
      bankLabel: "Santander",
      cutoffRule: "fixed",
      paymentAnchor: "base_cutoff",
      paymentDays: 20,
      summary:
        "Día de corte fijo (incluso en sábado o domingo); el pago (+20 días naturales) pasa al siguiente día hábil si cae en inhábil.",
    },
  },
  {
    pattern: /\bbbva\b/i,
    rule: {
      bankLabel: "BBVA",
      cutoffRule: "fixed",
      paymentAnchor: "base_cutoff",
      paymentDays: 20,
      summary:
        "Día de corte fijo cada mes; el pago (+20 días naturales) pasa al siguiente día hábil si cae en inhábil.",
    },
  },
  {
    pattern: /\bhsbc\b/i,
    rule: {
      bankLabel: "HSBC",
      cutoffRule: "fixed",
      paymentAnchor: "base_cutoff",
      paymentDays: 20,
      summary:
        "Día de corte fijo cada mes; el pago (+20 días naturales) pasa al siguiente día hábil si cae en inhábil.",
    },
  },
  {
    pattern: /\bscotiabank\b/i,
    rule: {
      bankLabel: "Scotiabank",
      cutoffRule: "fixed",
      paymentAnchor: "base_cutoff",
      paymentDays: 20,
      summary:
        "Día de corte fijo cada mes; el pago (+20 días naturales) pasa al siguiente día hábil si cae en inhábil.",
    },
  },
];

const DEFAULT_BANK_CYCLE_RULE: BankCycleRule = {
  bankLabel: "Regla estándar CONDUSEF",
  cutoffRule: "fixed",
  paymentAnchor: "base_cutoff",
  paymentDays: 20,
  summary:
    "Día de corte fijo y pago a +20 días naturales; si la fecha límite de pago cae en fin de semana o día inhábil bancario, pasa al siguiente día hábil.",
};

export function getBankCycleRule(institution = "", accountName = ""): BankCycleRule {
  const sources = [institution.trim(), accountName.trim()];
  for (const text of sources) {
    if (!text) continue;
    for (const entry of BANK_CYCLE_RULES) {
      if (entry.pattern.test(text)) {
        return entry.rule;
      }
    }
  }
  return DEFAULT_BANK_CYCLE_RULE;
}

export function addBankingBusinessDays(
  startDate: Date,
  businessDays: number
): { date: Date; skippedNonBusinessDays: boolean } {
  const effectiveStart = nextBankingBusinessDay(startDate);
  const d = new Date(effectiveStart.date.getTime());
  let skipped = effectiveStart.shifted;
  let remaining = Math.max(0, Math.floor(businessDays));

  while (remaining > 0) {
    d.setDate(d.getDate() + 1);
    if (isBankingBusinessDay(d)) {
      remaining--;
    } else {
      skipped = true;
    }
  }

  return { date: d, skippedNonBusinessDays: skipped };
}

const BANK_STATEMENT_BUSINESS_DAYS: Array<{
  pattern: RegExp;
  bankLabel: string;
  days: number;
}> = [
  { pattern: /\b(nu|nubank)\b/i, bankLabel: "Nu", days: 1 },
  { pattern: /\b(openbank|open)\b/i, bankLabel: "Openbank", days: 2 },
  { pattern: /(mercado\s*pago|mercadopago)/i, bankLabel: "Mercado Pago", days: 2 },
  { pattern: /\bbbva\b/i, bankLabel: "BBVA", days: 2 },
  { pattern: /\bsantander\b/i, bankLabel: "Santander", days: 2 },
  { pattern: /\bbanorte\b/i, bankLabel: "Banorte", days: 3 },
  { pattern: /\b(banamex|citibanamex|costco)\b/i, bankLabel: "Banamex", days: 3 },
  { pattern: /\bhsbc\b/i, bankLabel: "HSBC", days: 4 },
  { pattern: /\b(amex|american\s*express)\b/i, bankLabel: "Amex", days: 2 },
  { pattern: /\bscotiabank\b/i, bankLabel: "Scotiabank", days: 3 },
];

export function suggestStatementDelayDays(
  institution: string,
  accountName = ""
): { days: number; bankLabel: string } {
  const sources = [institution.trim(), accountName.trim()];
  for (const text of sources) {
    if (!text) continue;
    for (const rule of BANK_STATEMENT_BUSINESS_DAYS) {
      if (rule.pattern.test(text)) {
        return { days: rule.days, bankLabel: rule.bankLabel };
      }
    }
  }
  return { days: 3, bankLabel: "estándar" };
}

function toLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatShortDateEs(date: Date): string {
  return `${WEEKDAYS_SHORT_ES[date.getDay()]} ${date.getDate()} ${MONTHS_SHORT_ES[date.getMonth()]}`;
}

function getEffectiveDayForMonth(year: number, monthIndex0: number, dayOfMonth: number) {
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const clamped = Math.min(Math.max(1, dayOfMonth), daysInMonth);
  return nextBankingBusinessDay(new Date(year, monthIndex0, clamped));
}

function computeCycleForMonth(
  year: number,
  monthIndex0: number,
  cutoffDay: number,
  rule: BankCycleRule
) {
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const clamped = Math.min(Math.max(1, cutoffDay), daysInMonth);
  const baseCutoffDate = new Date(year, monthIndex0, clamped);

  let cutoffDate = baseCutoffDate;
  let cutoffShifted = false;
  let cutoffShiftDirection: "earlier" | "later" | null = null;

  if (rule.cutoffRule === "previous") {
    const res = previousBankingBusinessDay(baseCutoffDate);
    cutoffDate = res.date;
    cutoffShifted = res.shifted;
    if (res.shifted) cutoffShiftDirection = "earlier";
  } else if (rule.cutoffRule === "next") {
    const res = nextBankingBusinessDay(baseCutoffDate);
    cutoffDate = res.date;
    cutoffShifted = res.shifted;
    if (res.shifted) cutoffShiftDirection = "later";
  }

  const anchorDate =
    rule.paymentAnchor === "effective_cutoff" ? cutoffDate : baseCutoffDate;
  const rawPay = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate() + rule.paymentDays
  );
  const effectivePay = nextBankingBusinessDay(rawPay);

  return {
    baseCutoffDate,
    cutoffDate,
    cutoffShifted,
    cutoffShiftDirection,
    paymentDate: effectivePay.date,
    paymentShifted: effectivePay.shifted,
  };
}

export function suggestPaymentFromCutoff(
  cutoffDay: number,
  institution = "",
  accountName = "",
  now = new Date()
) {
  const rule = getBankCycleRule(institution, accountName);
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const thisCycle = computeCycleForMonth(now.getFullYear(), now.getMonth(), cutoffDay, rule);
  const activeCycle =
    thisCycle.paymentDate >= todayMidnight
      ? thisCycle
      : computeCycleForMonth(now.getFullYear(), now.getMonth() + 1, cutoffDay, rule);

  return {
    paymentDay: activeCycle.paymentDate.getDate(),
    cutoffDate: activeCycle.cutoffDate,
    paymentDate: activeCycle.paymentDate,
    cutoffShifted: activeCycle.cutoffShifted,
    cutoffShiftDirection: activeCycle.cutoffShiftDirection,
    paymentShifted: activeCycle.paymentShifted,
    rule,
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

export function getNextCardCycleInfo(
  cutoffDay: number | null,
  paymentDay: number | null,
  institution = "",
  accountName = "",
  now = new Date()
) {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msPerDay = 1000 * 60 * 60 * 24;
  const rule = getBankCycleRule(institution, accountName);

  const cycles = cutoffDay
    ? [-1, 0, 1, 2].map((offset) =>
        computeCycleForMonth(
          todayMidnight.getFullYear(),
          todayMidnight.getMonth() + offset,
          cutoffDay,
          rule
        )
      )
    : [];

  const nextCutoffCycle = cycles.find((c) => c.cutoffDate >= todayMidnight) || null;
  const prevCutoffCycle =
    [...cycles].reverse().find((c) => c.cutoffDate <= todayMidnight) || null;
  const nextRulePayCycle = cycles.find((c) => c.paymentDate >= todayMidnight) || null;

  const daysToCutoff = nextCutoffCycle
    ? Math.round((nextCutoffCycle.cutoffDate.getTime() - todayMidnight.getTime()) / msPerDay)
    : null;

  let paymentDate: Date | null = null;
  let paymentShifted = false;

  if (nextRulePayCycle) {
    if (!paymentDay) {
      paymentDate = nextRulePayCycle.paymentDate;
      paymentShifted = nextRulePayCycle.paymentShifted;
    } else {
      const ruleDay = nextRulePayCycle.paymentDate.getDate();
      const diffMod = Math.min(
        Math.abs(paymentDay - ruleDay),
        31 - Math.abs(paymentDay - ruleDay)
      );
      if (diffMod <= 5) {
        paymentDate = nextRulePayCycle.paymentDate;
        paymentShifted = nextRulePayCycle.paymentShifted;
      } else {
        const manualNext = getNextEffectiveDate(paymentDay, todayMidnight);
        paymentDate = manualNext.date;
        paymentShifted = manualNext.shifted;
      }
    }
  } else if (paymentDay) {
    const manualNext = getNextEffectiveDate(paymentDay, todayMidnight);
    paymentDate = manualNext.date;
    paymentShifted = manualNext.shifted;
  }

  const daysToPayment = paymentDate
    ? Math.round((paymentDate.getTime() - todayMidnight.getTime()) / msPerDay)
    : null;

  let purchaseTip: { tone: "ideal" | "wait" | "info"; text: string } | null = null;
  if (cutoffDay && nextCutoffCycle && daysToCutoff !== null) {
    const daysSinceLastCutoff = prevCutoffCycle
      ? Math.round((todayMidnight.getTime() - prevCutoffCycle.cutoffDate.getTime()) / msPerDay)
      : 99;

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
        } (${formatShortDateEs(nextCutoffCycle.cutoffDate)}). Si planeas una compra grande, espérate al día siguiente del corte para tener casi 50 días para pagarla.`,
      };
    } else {
      purchaseTip = {
        tone: "info",
        text: `Tip de compra grande: hazla justo después de tu corte (día ${cutoffDay}) para aprovechar hasta ~50 días sin intereses.`,
      };
    }
  }

  return {
    cutoffDate: nextCutoffCycle?.cutoffDate ?? null,
    daysToCutoff,
    cutoffShifted: nextCutoffCycle?.cutoffShifted ?? false,
    cutoffShiftDirection: nextCutoffCycle?.cutoffShiftDirection ?? null,
    paymentDate,
    daysToPayment,
    paymentShifted,
    purchaseTip,
    rule,
  };
}

export interface StatementReminderInfo {
  cycleKey: string;
  cutoffDate: Date;
  cutoffShifted: boolean;
  readyDate: Date;
  adjustedForNonBusinessDays: boolean;
  delayBusinessDays: number;
  suggestedDays: number;
  bankLabel: string;
  isDue: boolean;
  daysUntilReady: number;
  daysSinceReady: number;
}

export function getStatementReminderInfo(
  cutoffDay: number | null,
  institution: string,
  accountName: string,
  customDelayDays: number | null | undefined,
  now = new Date()
): StatementReminderInfo | null {
  if (!cutoffDay || cutoffDay < 1 || cutoffDay > 31) return null;

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msPerDay = 1000 * 60 * 60 * 24;

  const suggestion = suggestStatementDelayDays(institution, accountName);
  const delayBusinessDays =
    customDelayDays !== null && customDelayDays !== undefined && customDelayDays >= 0
      ? Math.min(15, Math.floor(customDelayDays))
      : suggestion.days;

  const bankRule = getBankCycleRule(institution, accountName);
  const lastCutoffCandidates = [-1, 0, 1].map((offset) =>
    computeCycleForMonth(
      todayMidnight.getFullYear(),
      todayMidnight.getMonth() + offset,
      cutoffDay,
      bankRule
    )
  );
  const lastCutoffCycle =
    [...lastCutoffCandidates].reverse().find((c) => c.cutoffDate <= todayMidnight) ||
    lastCutoffCandidates[0];
  const ready = addBankingBusinessDays(lastCutoffCycle.cutoffDate, delayBusinessDays);
  const daysSinceReady = Math.round(
    (todayMidnight.getTime() - ready.date.getTime()) / msPerDay
  );
  const daysUntilReady = -daysSinceReady;

  const isDue = daysSinceReady >= 0 && daysSinceReady <= 14;

  return {
    cycleKey: toLocalIso(lastCutoffCycle.cutoffDate),
    cutoffDate: lastCutoffCycle.cutoffDate,
    cutoffShifted: lastCutoffCycle.cutoffShifted,
    readyDate: ready.date,
    adjustedForNonBusinessDays: lastCutoffCycle.cutoffShifted || ready.skippedNonBusinessDays,
    delayBusinessDays,
    suggestedDays: suggestion.days,
    bankLabel: suggestion.bankLabel,
    isDue,
    daysUntilReady,
    daysSinceReady,
  };
}
