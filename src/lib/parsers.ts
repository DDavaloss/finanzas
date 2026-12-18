import { Account } from "@/types/finance";
import { getTodayIso } from "./format";

export interface ParsedStatementRow {
  lineNumber: number;
  date: string;
  description: string;
  merchant: string;
  type: "expense" | "income";
  amountCents: number;
  installmentsTotal: number;
  installmentsCurrent: number;
  rawLine: string;
}

export interface StatementMetadata {
  bank: "openbank" | "banorte" | "banamex" | "santander" | "generic";
  bankLabel: string;
  last4?: string;
  clabe?: string;
  cutoffDate?: string;
  paymentDueDate?: string;
  pagoNoInteresesCents?: number;
  totalDebtCents?: number;
  creditLimitCents?: number;
}

export interface ParsedStatementDocument {
  metadata: StatementMetadata;
  rows: ParsedStatementRow[];
}

const MONTH_MAP_ES: Record<string, string> = {
  ene: "01",
  jan: "01",
  feb: "02",
  mar: "03",
  abr: "04",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  ago: "08",
  aug: "08",
  sep: "09",
  sept: "09",
  oct: "10",
  nov: "11",
  dic: "12",
  dec: "12",
};

function normalizeDateToken(raw: string): string | null {
  const clean = raw.trim().replace(/\./g, "");

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(clean);
  if (isoMatch) {
    const m = isoMatch[2].padStart(2, "0");
    const d = isoMatch[3].padStart(2, "0");
    return `${isoMatch[1]}-${m}-${d}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(clean);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // DD MMM YYYY or DD-MMM-YYYY or DD/MMM/YYYY
  const textMatch = /^(\d{1,2})[\s/-]+([a-zA-Záéíóú]{3,4})(?:[\s/-]+(\d{2,4}))?$/i.exec(
    clean
  );
  if (textMatch) {
    const day = Number(textMatch[1]);
    const monthKey = textMatch[2].toLowerCase();
    const month = MONTH_MAP_ES[monthKey];
    if (month && day >= 1 && day <= 31) {
      let year = textMatch[3] ? Number(textMatch[3]) : new Date().getFullYear();
      if (year < 100) year += 2000;
      return `${year}-${month}-${String(day).padStart(2, "0")}`;
    }
  }

  return null;
}

function parseMoneyToken(raw: string): { cents: number; negative: boolean; isCredit: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isCredit = /\b(cr|abono|deposito)\b/i.test(trimmed);
  const negative = trimmed.startsWith("-") || (trimmed.startsWith("(") && trimmed.endsWith(")"));
  const cleaned = trimmed
    .replace(/[$€£,\s()]/g, "")
    .replace(/[-+]/g, "")
    .replace(/\b(MXN|USD|EUR|CR|DB|MN|M\.N\.)\b/gi, "");

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return { cents: Math.round(num * 100), negative, isCredit };
}

function extractMsiFromDescription(desc: string): {
  total: number;
  current: number;
} {
  // Matches: "03/12", "3 de 12", "07 DE 18 MSI"
  const m = /\b(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b(?:\s*msi)?/i.exec(desc);
  if (m) {
    const cur = Number(m[1]);
    const tot = Number(m[2]);
    if (tot >= 2 && tot <= 48 && cur >= 1 && cur <= tot && ![31, 30, 29, 28].includes(tot)) {
      return { total: tot, current: cur };
    }
  }
  const msiOnly = /\b(\d{1,2})\s*msi\b/i.exec(desc);
  if (msiOnly) {
    const tot = Number(msiOnly[1]);
    if (tot >= 2 && tot <= 48) {
      return { total: tot, current: 1 };
    }
  }
  return { total: 1, current: 1 };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function cleanStatementMerchant(desc: string): string {
  return desc
    .replace(/^Compra\s+en\s+(?:l[ií]nea\s+en\s+)?/i, "")
    .replace(/\s*,\s*-$/g, "")
    .replace(/\s+\b(?:CME|NWM|CGA|AGL|SEC|AME|GLR|STC|GMA)\s*[A-Z0-9]{6,14}\b/g, "")
    .replace(/\s+[A-Z]{3}\d{6}[A-Z0-9]{3,6}\b/g, "")
    .replace(/\s+\[Adic\.\s*\d{4}\]$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 80);
}

function findNextAmountCents(lines: string[], startIdx: number, lookahead = 12): number | undefined {
  for (let i = startIdx; i < Math.min(lines.length, startIdx + lookahead); i++) {
    const m = /^\$?\s*([\d,]+\.\d{2})\s*$/.exec(lines[i]);
    if (m) {
      const n = Number(m[1].replace(/,/g, ""));
      if (Number.isFinite(n)) return Math.round(n * 100);
    }
  }
  return undefined;
}

function findNextDateIso(lines: string[], startIdx: number, lookahead = 10): string | undefined {
  for (let i = startIdx; i < Math.min(lines.length, startIdx + lookahead); i++) {
    const cleaned = lines[i]
      .replace(/^(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo),?\s*/i, "")
      .trim();
    const d = normalizeDateToken(cleaned);
    if (d) return d;
  }
  return undefined;
}

function parseOpenbankStatement(normalized: string): ParsedStatementDocument {
  const lines = normalized.split("\n").map((l) => l.trim());
  const metadata: StatementMetadata = {
    bank: "openbank",
    bankLabel: "Openbank",
  };

  for (let i = 0; i < Math.min(lines.length, 230); i++) {
    const line = lines[i];
    if (!metadata.last4) {
      const m = /\*{4,12}(\d{4})/.exec(line);
      if (m) metadata.last4 = m[1];
    }
    if (!metadata.clabe && /^Cuenta Clabe$/i.test(line)) {
      for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
        if (/^\d{18}$/.test(lines[j])) {
          metadata.clabe = lines[j];
          break;
        }
      }
    }
    if (!metadata.cutoffDate && /^Fecha de corte\b/i.test(line)) {
      const datesFound: string[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 35); j++) {
        const d = normalizeDateToken(lines[j]);
        if (d) datesFound.push(d);
      }
      if (datesFound[0]) metadata.cutoffDate = datesFound[0];
      if (datesFound[1]) metadata.paymentDueDate = datesFound[1];
    }
    if (metadata.pagoNoInteresesCents === undefined && /^Pago para no generar intereses2?$/i.test(line)) {
      metadata.pagoNoInteresesCents = findNextAmountCents(lines, i + 1, 20);
    }
    if (metadata.totalDebtCents === undefined && /^Saldo cargos regulares:/i.test(line)) {
      const amounts: number[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 15); j++) {
        const am = /^\$\s*([\d,]+\.\d{2})$/.exec(lines[j]);
        if (am) amounts.push(Math.round(Number(am[1].replace(/,/g, "")) * 100));
      }
      if (amounts[2] !== undefined) metadata.totalDebtCents = amounts[2];
    }
    if (metadata.creditLimitCents === undefined && /^L[ií]mite de cr[eé]dito/i.test(line)) {
      metadata.creditLimitCents = findNextAmountCents(lines, i + 1, 10);
    }
  }

  const rows: ParsedStatementRow[] = [];

  // 1. MSI section (Openbank does not duplicate MSI monthly charges in the regular movements section)
  const msiStart = normalized.indexOf("COMPRAS Y CARGOS DIFERIDOS A MESES SIN INTERESES");
  const msiEnd = normalized.indexOf("CARGOS, ABONOS Y COMPRAS REGULARES");
  if (msiStart !== -1 && msiEnd > msiStart) {
    const msiBlock = normalized
      .slice(msiStart, msiEnd)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const msiDates: string[] = [];
    const msiAmounts: number[] = [];
    const msiPayNums: number[] = [];
    const msiDescs: string[] = [];
    let currentDesc = "";

    for (const l of msiBlock) {
      if (
        /^(?:COMPRAS Y CARGOS|Tarjeta |Fecha de|Descripci[oó]n|Monto original|Saldo|pendiente|Intereses|IVA |Pago|requerido|N[uú]m\.|Tasa de|aplicable|intereses|interes[eé]s|operaci[oó]n|del periodo|pago|\d+\.\d+\s*%)/i.test(
          l
        )
      ) {
        if (currentDesc) {
          msiDescs.push(currentDesc.trim());
          currentDesc = "";
        }
        continue;
      }
      if (/^\d{2}-\d{2}-\d{4}$/.test(l)) {
        if (currentDesc) {
          msiDescs.push(currentDesc.trim());
          currentDesc = "";
        }
        const d = normalizeDateToken(l);
        if (d) msiDates.push(d);
      } else if (/^\$\s*([\d,]+\.\d{2})$/.test(l)) {
        if (currentDesc) {
          msiDescs.push(currentDesc.trim());
          currentDesc = "";
        }
        const n = Number(l.replace(/[$,\s]/g, ""));
        if (Number.isFinite(n)) msiAmounts.push(Math.round(n * 100));
      } else if (/^\d{2,3}$/.test(l)) {
        if (currentDesc) {
          msiDescs.push(currentDesc.trim());
          currentDesc = "";
        }
        msiPayNums.push(Number(l));
      } else if (/^Compra\s+en/i.test(l) || currentDesc) {
        currentDesc = currentDesc ? `${currentDesc} ${l}` : l;
      }
    }
    if (currentDesc) msiDescs.push(currentDesc.trim());

    for (let i = 0; i < msiDescs.length; i++) {
      const origCents = msiAmounts[i * 3];
      const reqCents = msiAmounts[i * 3 + 2];
      const curPay = msiPayNums[i] || 1;
      if (reqCents && reqCents > 0) {
        const totalMonths =
          origCents && origCents > reqCents ? Math.max(2, Math.round(origCents / reqCents)) : 1;
        const cleanDesc = msiDescs[i]
          .replace(/^Compra\s+en\s+(?:l[ií]nea\s+en\s+)?/i, "")
          .replace(/\s*,\s*-$/g, "")
          .trim();
        const msiSuffix = totalMonths > 1 ? ` (${String(curPay).padStart(2, "0")}/${String(totalMonths).padStart(2, "0")} MSI)` : "";
        rows.push({
          lineNumber: i + 1,
          date: metadata.cutoffDate || msiDates[i] || getTodayIso(),
          description: `${cleanDesc}${msiSuffix}`.slice(0, 120),
          merchant: cleanStatementMerchant(cleanDesc),
          type: "expense",
          amountCents: reqCents,
          installmentsTotal: totalMonths,
          installmentsCurrent: curPay,
          rawLine: cleanDesc,
        });
      }
    }
  }

  // 2. Regular movements section (column-split per page)
  const regStart = normalized.indexOf("CARGOS, ABONOS Y COMPRAS REGULARES");
  if (regStart !== -1) {
    let regEnd = normalized.indexOf("Total cargos", regStart);
    const altEnd = normalized.indexOf("CARGOS NO RECONOCIDOS", regStart);
    if (altEnd !== -1 && (regEnd === -1 || altEnd < regEnd)) regEnd = altEnd;
    const regSlice = normalized.slice(regStart, regEnd !== -1 ? regEnd : undefined);
    const chunks = regSlice.split(/\f|(?=Página\s+\d+\s+de\s+\d+)/);

    for (const chunk of chunks) {
      const chunkLines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
      const dates: string[] = [];
      const descriptions: string[] = [];
      const amounts: Array<{ cents: number; type: "expense" | "income" }> = [];

      for (const l of chunkLines) {
        if (
          /^(?:CARGOS, ABONOS|Tarjeta |Fecha de|Descripci[oó]n|Monto$|Notas$|Ver las notas|Emitido por|la Reforma|Número de cuenta|P[aá]gina \d+ de \d+|Fecha de recepci|Estatus|Folio del)/i.test(
            l
          )
        ) {
          continue;
        }
        if (/^\d{2}-\d{2}-\d{4}$/.test(l)) {
          const d = normalizeDateToken(l);
          if (d) dates.push(d);
          continue;
        }
        const amtMatch = /^([+-])\s*\$\s*([\d,]+\.\d{2})$/.exec(l);
        if (amtMatch) {
          const cents = Math.round(Number(amtMatch[2].replace(/,/g, "")) * 100);
          if (Number.isFinite(cents) && cents > 0) {
            amounts.push({ cents, type: amtMatch[1] === "+" ? "income" : "expense" });
          }
          continue;
        }
        if (
          /^(?:Compra\s+en|Pago\s+de\s+tarjeta|Abono|Bonificaci|Comisi|Inter[eé]s|Retiro|Disposici|Transferencia|Devoluci|Cargo)/i.test(
            l
          )
        ) {
          descriptions.push(l);
        }
      }

      const count = Math.min(descriptions.length, amounts.length);
      for (let i = 0; i < count; i++) {
        const rawDesc = descriptions[i];
        const cleanDesc = rawDesc
          .replace(/^Compra\s+en\s+(?:l[ií]nea\s+en\s+)?/i, "")
          .replace(/\s*,\s*-$/g, "")
          .trim()
          .slice(0, 120);
        const date = dates[i] || metadata.cutoffDate || getTodayIso();
        const msi = extractMsiFromDescription(cleanDesc);
        rows.push({
          lineNumber: rows.length + 1,
          date,
          description: cleanDesc,
          merchant: cleanStatementMerchant(cleanDesc),
          type: amounts[i].type,
          amountCents: amounts[i].cents,
          installmentsTotal: msi.total,
          installmentsCurrent: msi.current,
          rawLine: rawDesc,
        });
      }
    }
  }

  return { metadata, rows };
}

function parseBanorteStatement(normalized: string): ParsedStatementDocument {
  const lines = normalized.split("\n").map((l) => l.trim());
  const metadata: StatementMetadata = {
    bank: "banorte",
    bankLabel: "Banorte",
  };

  for (let i = 0; i < Math.min(lines.length, 210); i++) {
    const line = lines[i];
    if (!metadata.last4) {
      const m = /N[uú]mero de Tarjeta:\s*[\dX*-]+(\d{4})/i.exec(line);
      if (m) metadata.last4 = m[1];
    }
    if (!metadata.clabe) {
      const m = /N[uú]mero de Cuenta CLABE:\s*(\d{18})/i.exec(line);
      if (m) metadata.clabe = m[1];
    }
    if (!metadata.cutoffDate && /^Fecha de corte:/i.test(line)) {
      metadata.cutoffDate = findNextDateIso(lines, i + 1, 8);
    }
    if (!metadata.paymentDueDate && /^Fecha l[ií]mite de pago:/i.test(line)) {
      metadata.paymentDueDate = findNextDateIso(lines, i + 1, 6);
    }
    if (metadata.pagoNoInteresesCents === undefined && /^Pago para no generar intereses:/i.test(line)) {
      metadata.pagoNoInteresesCents = findNextAmountCents(lines, i + 1, 8);
    }
    if (metadata.totalDebtCents === undefined && /^Saldo deudor total:/i.test(line)) {
      // Banorte groups Saldo deudor total, Límite de crédito, Crédito disponible labels before their amounts
      const amounts: number[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 20); j++) {
        const am = /^\$([\d,]+\.\d{2})$/.exec(lines[j]);
        if (am) amounts.push(Math.round(Number(am[1].replace(/,/g, "")) * 100));
      }
      if (amounts[0] !== undefined) metadata.totalDebtCents = amounts[0];
      if (amounts[1] !== undefined) metadata.creditLimitCents = amounts[1];
    }
  }

  const rows: ParsedStatementRow[] = [];
  const regStart = normalized.indexOf("CARGOS, ABONOS Y COMPRAS REGULARES");
  if (regStart !== -1) {
    const regEnd = normalized.indexOf("Total cargos", regStart);
    const regLines = normalized
      .slice(regStart, regEnd !== -1 ? regEnd : undefined)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    let pendingEntries: Array<{ date: string; desc: string; raw: string; adicional?: string }> = [];
    let pendingAmounts: Array<{ cents: number; type: "expense" | "income" }> = [];
    let currentAdicional = "";
    let readingAmounts = false;

    const flushBatch = () => {
      const count = Math.min(pendingEntries.length, pendingAmounts.length);
      for (let i = 0; i < count; i++) {
        const e = pendingEntries[i];
        const a = pendingAmounts[i];
        const cleanedDesc = e.desc
          .replace(/\s+\b(?:SEC|AME|GLR|STC|GMA)\s+[A-Z0-9]{6,14}\b/g, "")
          .replace(/\s{2,}/g, " ")
          .trim();
        const suffix = e.adicional ? ` [Adic. ${e.adicional}]` : "";
        const fullDesc = `${cleanedDesc}${suffix}`.slice(0, 120);
        const msi = extractMsiFromDescription(cleanedDesc);
        rows.push({
          lineNumber: rows.length + 1,
          date: e.date,
          description: fullDesc,
          merchant: cleanStatementMerchant(cleanedDesc),
          type: a.type,
          amountCents: a.cents,
          installmentsTotal: msi.total,
          installmentsCurrent: msi.current,
          rawLine: e.raw,
        });
      }
      pendingEntries = [];
      pendingAmounts = [];
      readingAmounts = false;
    };

    for (const l of regLines) {
      const adicMatch = /^Tarjeta adicional\b.*(\d{4})$/i.exec(l);
      if (adicMatch) {
        if (pendingEntries.length > 0 && pendingAmounts.length > 0) flushBatch();
        currentAdicional = adicMatch[1];
        continue;
      }
      if (/^Tarjeta titular\b/i.test(l)) {
        if (pendingEntries.length > 0 && pendingAmounts.length > 0) flushBatch();
        currentAdicional = "";
        continue;
      }
      if (/^Monto$/i.test(l)) {
        readingAmounts = true;
        continue;
      }
      const amtMatch = /^([+-])\s*\$?\s*([+-])?\s*([\d,]+\.\d{2})$/.exec(l);
      if (amtMatch) {
        const cents = Math.round(Number(amtMatch[3].replace(/,/g, "")) * 100);
        if (Number.isFinite(cents) && cents > 0) {
          // Banorte: +$ is charge (expense), -$ or -$- is abono/bonificación (income)
          pendingAmounts.push({ cents, type: amtMatch[1] === "+" ? "expense" : "income" });
        }
        continue;
      }
      const txMatch = /^(\d{2}-[A-Z]{3}-\d{4})\s+\d{2}-[A-Z]{3}-\d{4}\s+(.+)$/i.exec(l);
      if (txMatch) {
        if (readingAmounts && pendingEntries.length > 0 && pendingAmounts.length > 0) {
          flushBatch();
        }
        const date = normalizeDateToken(txMatch[1]) || metadata.cutoffDate || getTodayIso();
        pendingEntries.push({
          date,
          desc: txMatch[2].trim(),
          raw: l,
          adicional: currentAdicional || undefined,
        });
        continue;
      }
      // Foreign currency detail subline (e.g. "05/07/26 139.8498 USD RT 17.3262")
      if (/^\d{2}\/\d{2}\/\d{2}\s+[\d.]+\s+[A-Z]{3}\s+RT\b/i.test(l) && pendingEntries.length > 0) {
        const last = pendingEntries[pendingEntries.length - 1];
        const usdMatch = /\b([\d.]+\s+[A-Z]{3})\b/i.exec(l);
        if (usdMatch) last.desc = `${last.desc} (${usdMatch[1]})`;
      }
    }
    flushBatch();
  }

  return { metadata, rows };
}

function parseBanamexStatement(normalized: string): ParsedStatementDocument {
  const lines = normalized.split("\n").map((l) => l.trim());
  const metadata: StatementMetadata = {
    bank: "banamex",
    bankLabel: "Banamex",
  };

  for (let i = 0; i < Math.min(lines.length, 230); i++) {
    const line = lines[i];
    if (!metadata.last4) {
      const m = /\b\d{4}\s+\d{4}\s+\d{4}\s+(\d{4})\b/.exec(line) || /N[uú]mero de tarjeta:\s*\d{12}(\d{4})/i.exec(line);
      if (m) metadata.last4 = m[1];
    }
    if (!metadata.clabe && /^CLABE Interbancaria$/i.test(line)) {
      for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
        if (/^\d{18}$/.test(lines[j])) {
          metadata.clabe = lines[j];
          break;
        }
      }
    }
    if (!metadata.cutoffDate && /^Fecha de corte:/i.test(line)) {
      const datesFound: string[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 20); j++) {
        const cleaned = lines[j]
          .replace(/^(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo),?\s*/i, "")
          .trim();
        const d = normalizeDateToken(cleaned);
        if (d) datesFound.push(d);
      }
      if (datesFound[0]) metadata.cutoffDate = datesFound[0];
      if (datesFound[1]) metadata.paymentDueDate = datesFound[1];
    }
    if (metadata.pagoNoInteresesCents === undefined && /^Pago para no generar intereses:/i.test(line)) {
      metadata.pagoNoInteresesCents = findNextAmountCents(lines, i + 1, 6);
    }
    if (metadata.totalDebtCents === undefined && /^Saldo deudor total:/i.test(line)) {
      metadata.totalDebtCents = findNextAmountCents(lines, i + 1, 20);
    }
    if (metadata.creditLimitCents === undefined && /^L[ií]mite de cr[eé]dito:/i.test(line)) {
      // In Banamex summary, Saldo deudor total comes first, then Límite de crédito
      const amounts: number[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 20); j++) {
        const am = /^\$\s*([\d,]+\.\d{2})$/.exec(lines[j]);
        if (am) amounts.push(Math.round(Number(am[1].replace(/,/g, "")) * 100));
      }
      if (amounts[1] !== undefined) metadata.creditLimitCents = amounts[1];
      else if (amounts[0] !== undefined) metadata.creditLimitCents = amounts[0];
    }
  }

  const rows: ParsedStatementRow[] = [];
  const regStart = normalized.indexOf("CARGOS, ABONOS Y COMPRAS REGULARES");
  if (regStart !== -1) {
    const regEnd = normalized.indexOf("Total cargos", regStart);
    const regSlice = normalized.slice(regStart, regEnd !== -1 ? regEnd : undefined);
    const chunks = regSlice.split(/\f|(?=Página\s+\d+\s+de\s+\d+)/);

    for (const chunk of chunks) {
      const chunkLines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
      const opDates: string[] = [];
      const descs: string[] = [];
      const signs: Array<"+" | "-"> = [];
      const amounts: number[] = [];

      for (const l of chunkLines) {
        if (
          /^(?:CARGOS, ABONOS|Tarjeta titular|N[uú]mero de tarjeta|P[aá]gina\s+\d+|Fecha de la|operaci[oó]n|Fecha$|de cargo|Descripci[oó]n del movimiento|Monto$|Notas:|^\.\.$|^NA$|^Saldo a$|^favor$|\+\$0\.00)/i.test(
            l
          )
        ) {
          continue;
        }
        if (/^\d{2}-[a-z]{3}-\d{4}$/i.test(l)) {
          if (descs.length === 0) {
            const d = normalizeDateToken(l);
            if (d) opDates.push(d);
          }
          continue;
        }
        const am = /^\$\s*([\d,]+\.\d{2})$/.exec(l);
        if (am) {
          const cents = Math.round(Number(am[1].replace(/,/g, "")) * 100);
          if (Number.isFinite(cents) && cents > 0) amounts.push(cents);
          continue;
        }
        if (l === "+" || l === "-") {
          signs.push(l);
          continue;
        }
        let work = l;
        const leadDate = /^\d{2}-[a-z]{3}-\d{4}\b\s*/i.exec(work);
        if (leadDate) work = work.slice(leadDate[0].length).trim();
        const trailSign = /\s+([+-])$/.exec(work);
        if (trailSign) {
          signs.push(trailSign[1] as "+" | "-");
          work = work.slice(0, trailSign.index).trim();
        }
        if (work) {
          descs.push(work.replace(/\s{2,}/g, " "));
        }
      }

      const count = Math.min(descs.length, amounts.length);
      for (let i = 0; i < count; i++) {
        const rawDesc = descs[i];
        const sign = signs[i] || (/abono|gracias|bonificaci/i.test(rawDesc) ? "-" : "+");
        const cleanDesc = rawDesc
          .replace(/\s+\b(?:CME|NWM|CGA|AGL)\s*[A-Z0-9]{6,14}\b/g, "")
          .replace(/\s{2,}/g, " ")
          .trim()
          .slice(0, 120);
        const date = opDates[i] || metadata.cutoffDate || getTodayIso();
        const msi = extractMsiFromDescription(cleanDesc);
        rows.push({
          lineNumber: rows.length + 1,
          date,
          description: cleanDesc,
          merchant: cleanStatementMerchant(cleanDesc),
          type: sign === "-" ? "income" : "expense",
          amountCents: amounts[i],
          installmentsTotal: msi.total,
          installmentsCurrent: msi.current,
          rawLine: rawDesc,
        });
      }
    }
  }

  return { metadata, rows };
}

function cleanOcrMarkdown(text: string): string {
  return text
    .replace(/~~/g, "")
    .replace(/<\/?(?:u|mark|sup|b|strong|em|i)>/gi, "")
    .replace(/十/g, "+")
    .replace(/■/g, "-");
}

function parseSantanderStatement(normalized: string): ParsedStatementDocument {
  const cleaned = cleanOcrMarkdown(normalized);
  const metadata: StatementMetadata = {
    bank: "santander",
    bankLabel: "Santander",
  };

  const lines = cleaned.split("\n").map((l) => l.trim());
  for (const rawLine of lines) {
    const flat = rawLine.replace(/<br\s*\/?>/gi, "\n").replace(/[ \t]{2,}/g, " ");
    if (!metadata.last4) {
      const m = /N[uú]mero de (?:tarjeta|cuenta):\s*(?:\d{4}\s+){3}(\d{4})/i.exec(flat);
      if (m) metadata.last4 = m[1];
    }
    if (!metadata.clabe) {
      const m = /CLABE:\s*(\d{18})\b/i.exec(flat);
      if (m) metadata.clabe = m[1];
    }

    if (rawLine.startsWith("|")) {
      const cells = rawLine
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.replace(/[ \t]{2,}/g, " ").trim());

      for (let idx = 0; idx < cells.length; idx++) {
        const cell = cells[idx];
        const nextCell = cells[idx + 1] || "";

        if (!metadata.cutoffDate && /Fecha de corte:/i.test(cell)) {
          const firstLine = nextCell.split(/<br\s*\/?>/i)[0]?.trim() || "";
          const dm = /(\d{1,2}\s*-\s*[a-z]{3}\s*-\s*\d{4})/i.exec(firstLine);
          if (dm) {
            const d = normalizeDateToken(dm[1].replace(/\s+/g, ""));
            if (d) metadata.cutoffDate = d;
          }
        }

        if (!metadata.paymentDueDate && /Fecha\s+l[ií]mite\s*de\s*pago/i.test(cell)) {
          const dateStr = nextCell
            .replace(/<br\s*\/?>/gi, " ")
            .replace(/^(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo),?\s*/i, "")
            .trim();
          const dm = /(\d{1,2}\s*-\s*[a-z]{3}\s*-\s*\d{4})/i.exec(dateStr);
          if (dm) {
            const d = normalizeDateToken(dm[1].replace(/\s+/g, ""));
            if (d) metadata.paymentDueDate = d;
          }
        }

        if (
          metadata.pagoNoInteresesCents === undefined &&
          /Pago para no generar intereses/i.test(cell)
        ) {
          const am = /\$\s*([\d,]+\.\d{2})/.exec(nextCell);
          if (am) {
            const n = Number(am[1].replace(/,/g, ""));
            if (Number.isFinite(n)) metadata.pagoNoInteresesCents = Math.round(n * 100);
          }
        }

        if (
          metadata.totalDebtCents === undefined &&
          /Saldo\s+deudor\s*total/i.test(cell) &&
          /L[ií]mite\s+de\s+cr[eé]dito/i.test(cell)
        ) {
          const matches = Array.from(nextCell.matchAll(/\$\s*([\d,]+\.\d{2})/g));
          if (matches[0]) {
            const n = Number(matches[0][1].replace(/,/g, ""));
            if (Number.isFinite(n)) metadata.totalDebtCents = Math.round(n * 100);
          }
          if (matches[1]) {
            const n = Number(matches[1][1].replace(/,/g, ""));
            if (Number.isFinite(n)) metadata.creditLimitCents = Math.round(n * 100);
          }
        }
      }
    }
  }

  const rows: ParsedStatementRow[] = [];
  const regMatch = /CARGOS\s*,?\s*ABONOS\s+Y\s+COMPRAS\s+REGULARES/i.exec(cleaned);
  if (regMatch) {
    const regStart = regMatch.index;
    const totalEnd = cleaned.indexOf("Total de cargos", regStart);
    const altEnd = cleaned.indexOf("ATENCIÓN DE QUEJAS", regStart);
    let regEnd = totalEnd;
    if (altEnd !== -1 && (regEnd === -1 || altEnd < regEnd)) regEnd = altEnd;

    const regLines = cleaned
      .slice(regStart, regEnd !== -1 ? regEnd : undefined)
      .split("\n")
      .map((l) => l.trim());

    for (const l of regLines) {
      if (!l.startsWith("|")) continue;
      if (/^\|?[\s:-]+\|[\s|:-]*$/.test(l)) continue;

      const cells = l
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
      if (cells.length < 2) continue;

      const joinedLower = cells.join(" ").toLowerCase();
      if (/total de cargos|total de abonos|descripci[oó]n del movimiento/.test(joinedLower)) {
        continue;
      }

      const firstCellLines = cells[0]
        .split(/<br\s*\/?>/i)
        .map((part) => part.replace(/\s{2,}/g, " ").trim())
        .filter(Boolean);
      if (firstCellLines.length === 0) continue;

      const dateMatch = /^(\d{1,2}\s*-\s*[a-z]{3}\s*-\s*\d{4})\s+(\d{1,2}\s*-\s*[a-z]{3}\s*-\s*\d{4})\s*(.*)$/i.exec(
        firstCellLines[0]
      );
      if (!dateMatch) continue;

      const date =
        normalizeDateToken(dateMatch[1].replace(/\s+/g, "")) ||
        metadata.cutoffDate ||
        getTodayIso();

      const descParts: string[] = [];
      if (dateMatch[3].trim()) descParts.push(dateMatch[3].trim());
      for (let p = 1; p < firstCellLines.length; p++) {
        const extra = firstCellLines[p];
        // Skip RFC line such as "MFU 761216140", "LACI6501276K1", "LODJ730906724", "FAR 990518K78"
        if (/^[A-Z&Ñ]{3,4}\s*\d{6}[A-Z0-9]{3}$/i.test(extra)) continue;
        descParts.push(extra);
      }

      const rawDesc = descParts.join(" ").replace(/\s{2,}/g, " ").trim();
      const cleanDesc = rawDesc
        .replace(/\s+\b[A-Z&Ñ]{3,4}\s*\d{6}[A-Z0-9]{3}\b$/i, "")
        .trim()
        .slice(0, 120);
      if (!cleanDesc) continue;

      // Amount in the last non-empty cell containing $
      let amountCents = 0;
      for (let c = cells.length - 1; c >= 1; c--) {
        const cellText = cells[c].replace(/<br\s*\/?>/gi, " ").trim();
        if (!cellText) continue;
        const am = /\$\s*([\d,]+\.\d{2})/.exec(cellText);
        if (am) {
          const n = Number(am[1].replace(/,/g, ""));
          if (Number.isFinite(n) && n > 0) {
            amountCents = Math.round(n * 100);
          }
          break;
        }
      }
      if (!amountCents) continue;

      const signCell = (cells.length >= 3 ? cells[1] : "").replace(/<br\s*\/?>/gi, " ").trim();
      let txType: "expense" | "income" = "expense";
      if (signCell.includes("-")) {
        txType = "income";
      } else if (signCell.includes("+")) {
        txType = "expense";
      } else if (
        /\b(pago por transferencia|abono|su pago|gracias|bonificaci|reembolso|devoluci|cashback)\b/i.test(
          cleanDesc
        )
      ) {
        txType = "income";
      }

      const msi = extractMsiFromDescription(cleanDesc);
      rows.push({
        lineNumber: rows.length + 1,
        date,
        description: cleanDesc,
        merchant: cleanStatementMerchant(cleanDesc),
        type: txType,
        amountCents,
        installmentsTotal: msi.total,
        installmentsCurrent: msi.current,
        rawLine: rawDesc,
      });
    }
  }

  return { metadata, rows };
}

export function parseBankStatementDocument(rawContent: string): ParsedStatementDocument {
  const normalized = rawContent.replace(/\u00a0/g, " ").replace(/\r\n/g, "\n");

  if (/Openbank\s+M[eé]xico|Tarjeta\s+de\s+Cr[eé]dito\s+Open/i.test(normalized)) {
    const parsed = parseOpenbankStatement(normalized);
    if (parsed.rows.length > 0) return parsed;
  }

  if (/Banco\s+Mercantil\s+del\s+Norte|Estado\s+de\s+Cuenta\s+Platinum|Recompensa\s+Total\s+Banorte/i.test(normalized)) {
    const parsed = parseBanorteStatement(normalized);
    if (parsed.rows.length > 0) return parsed;
  }

  if (/BANCO\s+NACIONAL\s+DE\s+MEXICO|COSTCO\s+BANAMEX|\bBANAMEX\b/i.test(normalized)) {
    const parsed = parseBanamexStatement(normalized);
    if (parsed.rows.length > 0) return parsed;
  }

  if (
    !/Openbank\s+M[eé]xico/i.test(normalized) &&
    /Banco\s+Santander\s+M[eé]xico|SANTANDER\s+LIKEU|ueac@santander\.com\.mx|##\s*Santander/i.test(
      normalized
    )
  ) {
    const parsed = parseSantanderStatement(normalized);
    if (parsed.rows.length > 0) return parsed;
  }

  return {
    metadata: { bank: "generic", bankLabel: "Formato genérico" },
    rows: parseGenericStatementMarkdown(normalized),
  };
}

export function parseStatementMarkdown(rawContent: string): ParsedStatementRow[] {
  return parseBankStatementDocument(rawContent).rows;
}

function parseGenericStatementMarkdown(rawContent: string): ParsedStatementRow[] {
  const lines = rawContent.split(/\r?\n/);
  const rows: ParsedStatementRow[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx].trim();
    if (!rawLine) continue;
    // Skip markdown headings & table separator lines like |---|---|
    if (/^#{1,6}\s/.test(rawLine)) continue;
    if (/^\|?[\s:-]+\|[\s|:-]*$/.test(rawLine)) continue;

    // 1. Pipe-delimited Markdown table row
    if (rawLine.includes("|")) {
      const cells = rawLine
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());

      if (cells.length >= 2) {
        // Skip header rows
        const joined = cells.join(" ").toLowerCase();
        if (
          /\bfecha\b/.test(joined) &&
          (/\bdescrip|\bconcepto|\bmovimiento|\bcomercio/.test(joined))
        ) {
          continue;
        }

        let date: string | null = null;
        const moneyCells: Array<{ idx: number; cents: number; negative: boolean; isCredit: boolean }> = [];
        const textCells: string[] = [];

        cells.forEach((cell, cIdx) => {
          if (!date) {
            const parsedDate = normalizeDateToken(cell);
            if (parsedDate) {
              date = parsedDate;
              return;
            }
          }
          const parsedMoney = parseMoneyToken(cell);
          if (parsedMoney) {
            moneyCells.push({ idx: cIdx, ...parsedMoney });
            return;
          }
          if (cell && !/^[-–—$0.]+$/.test(cell)) {
            textCells.push(cell);
          }
        });

        if (date && moneyCells.length > 0) {
          const desc = textCells.join(" — ").slice(0, 120) || "Movimiento estado de cuenta";
          let amountCents = moneyCells[moneyCells.length - 1].cents;
          let txType: "expense" | "income" = "expense";

          if (moneyCells.length >= 2) {
            // Often [Cargo, Abono] or [Cargo, Abono, Saldo] -> if 1st is cargo and 2nd is abono
            const first = moneyCells[0];
            const second = moneyCells[1];
            amountCents = first.cents;
            if (first.isCredit) txType = "income";
            if (moneyCells.length === 2 && second.cents > 0 && /abono|pago|deposito|reembolso/i.test(desc)) {
              txType = "income";
            }
          } else {
            const m = moneyCells[0];
            if (m.isCredit || /\b(abono|pago recibido|spei recibido|deposito|reembolso|bonificacion|cashback|gracias por su pago)\b/i.test(desc)) {
              txType = "income";
            } else if (m.negative) {
              txType = "expense";
            }
          }

          const msi = extractMsiFromDescription(desc);
          rows.push({
            lineNumber: idx + 1,
            date,
            description: desc,
            merchant: (textCells[0] || "").slice(0, 80),
            type: txType,
            amountCents,
            installmentsTotal: msi.total,
            installmentsCurrent: msi.current,
            rawLine,
          });
          continue;
        }
      }
    }

    // 2. CSV line (at least 3 comma-separated parts with a date and amount)
    if (rawLine.includes(",") && !rawLine.startsWith("-") && !rawLine.startsWith("*")) {
      const cols = splitCsvLine(rawLine);
      if (cols.length >= 3) {
        let date: string | null = null;
        let money: { cents: number; negative: boolean; isCredit: boolean } | null = null;
        const textCols: string[] = [];

        for (const col of cols) {
          if (!date) {
            const d = normalizeDateToken(col);
            if (d) {
              date = d;
              continue;
            }
          }
          if (!money) {
            const m = parseMoneyToken(col);
            if (m) {
              money = m;
              continue;
            }
          }
          if (col) textCols.push(col);
        }

        if (date && money) {
          const desc = textCols.join(" — ").slice(0, 120) || "Movimiento importado";
          const txType: "expense" | "income" =
            money.isCredit || /\b(abono|deposito|spei recibido|nomina|reembolso|cashback)\b/i.test(desc)
              ? "income"
              : "expense";
          const msi = extractMsiFromDescription(desc);
          rows.push({
            lineNumber: idx + 1,
            date,
            description: desc,
            merchant: (textCols[0] || "").slice(0, 80),
            type: txType,
            amountCents: money.cents,
            installmentsTotal: msi.total,
            installmentsCurrent: msi.current,
            rawLine,
          });
          continue;
        }
      }
    }

    // 3. Markdown bullet / free-form line: "- 14/12/2026 COSTCO MEXICO $1,249.50" or "14 dic 2026 Uber 145.00"
    const cleanBullet = rawLine.replace(/^[-*•]\s+/, "").trim();
    const dateStartMatch =
      /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[\s/-]+[a-zA-Záéíóú]{3,4}(?:[\s/-]+\d{2,4})?)\s+(.+)$/i.exec(
        cleanBullet
      );

    if (dateStartMatch) {
      const parsedDate = normalizeDateToken(dateStartMatch[1]);
      const rest = dateStartMatch[2];
      // Find trailing money amount
      const moneyEndMatch = /([+-]?\s*\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})|[+-]?\s*\$?\s*\d+(?:\.\d{1,2})?)\s*(MXN|USD|EUR|CR|M\.N\.)?$/i.exec(
        rest
      );

      if (parsedDate && moneyEndMatch) {
        const moneyToken = `${moneyEndMatch[1]} ${moneyEndMatch[2] || ""}`.trim();
        const parsedMoney = parseMoneyToken(moneyToken);
        if (parsedMoney) {
          const descRaw = rest.slice(0, moneyEndMatch.index).replace(/[\s\-–—]+$/, "").trim();
          const desc = (descRaw || "Movimiento").slice(0, 120);
          const isPositiveSign = /^\+/.test(moneyEndMatch[1].trim());
          const txType: "expense" | "income" =
            parsedMoney.isCredit ||
            isPositiveSign ||
            /\b(abono|deposito|spei recibido|nomina|reembolso|cashback|gracias por su pago)\b/i.test(
              desc
            )
              ? "income"
              : "expense";
          const msi = extractMsiFromDescription(desc);
          rows.push({
            lineNumber: idx + 1,
            date: parsedDate,
            description: desc,
            merchant: desc.split(/\s+[-–—]\s+/)[0].slice(0, 80),
            type: txType,
            amountCents: parsedMoney.cents,
            installmentsTotal: msi.total,
            installmentsCurrent: msi.current,
            rawLine,
          });
        }
      }
    }
  }

  return rows;
}

export interface ParsedWebhookEvent {
  amountCents: number;
  type: "expense" | "income";
  description: string;
  merchant: string;
  date: string;
  last4Hint: string;
  bankHint: string;
  cardNameHint: string;
}

const KNOWN_BANKS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\b(banamex|citibanamex)\b/i, name: "Banamex" },
  { pattern: /\bbanorte\b/i, name: "Banorte" },
  { pattern: /\bsantander\b/i, name: "Santander" },
  { pattern: /\bbbva\b/i, name: "BBVA" },
  { pattern: /\bhsbc\b/i, name: "HSBC" },
  { pattern: /\bopenbank\b/i, name: "Openbank" },
  { pattern: /\b(mercado\s*pago|mercadopago)\b/i, name: "Mercado Pago" },
  { pattern: /\b(nu|nubank)\b/i, name: "Nu" },
  { pattern: /\bbitso\b/i, name: "Bitso" },
  { pattern: /\bpaypal\b/i, name: "PayPal" },
  { pattern: /\brevolut\b/i, name: "Revolut" },
];

export function parseBankNotificationPayload(input: {
  source: "apple_pay" | "sms" | "email" | "general";
  amount?: string | number;
  type?: string;
  merchant?: string;
  description?: string;
  cardName?: string;
  last4?: string;
  date?: string;
  text?: string;
  subject?: string;
}): ParsedWebhookEvent | null {
  const combinedText = [input.subject, input.text, input.description, input.merchant]
    .filter(Boolean)
    .join(" ")
    .trim();

  // 1. Amount extraction
  let amountCents: number | null = null;
  if (input.amount !== undefined && input.amount !== null && String(input.amount).trim() !== "") {
    const clean = String(input.amount).replace(/[$€£,\s]/g, "").replace(/[^\d.-]/g, "");
    const num = Math.abs(Number(clean));
    if (Number.isFinite(num) && num > 0) {
      amountCents = Math.round(num * 100);
    }
  }
  if (!amountCents && combinedText) {
    const match =
      /(?:\$\s*|MXN\s*|USD\s*|monto(?:\s+de)?\s*:?\s*\$?\s*|por\s+\$?\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})|\d+(?:\.\d{1,2})?)/i.exec(
        combinedText
      ) || /(\d{1,3}(?:,\d{3})*\.\d{2})/.exec(combinedText);
    if (match) {
      const num = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(num) && num > 0) {
        amountCents = Math.round(num * 100);
      }
    }
  }
  if (!amountCents) return null;

  // 2. Income vs Expense detection
  let txType: "expense" | "income" = "expense";
  if (input.type === "income" || input.type === "expense") {
    txType = input.type;
  } else if (
    /\b(recibiste|recibido|spei recibido|abono|abonamos|deposito|depósito|ingreso|te transfirieron|transferencia recibida|reembolso|cashback|bonificacion|nomina|nómina)\b/i.test(
      combinedText
    )
  ) {
    txType = "income";
  }

  // 3. Last 4 digits hint
  let last4Hint = (input.last4 || "").replace(/\D/g, "").slice(-4);
  if (!last4Hint && combinedText) {
    const last4Match =
      /(?:\*{1,4}|••|terminaci[oó]n|term\.?|cta\.?|tarjeta(?:\s+con\s+terminaci[oó]n)?)\s*[-:#]?\s*(\d{4})\b/i.exec(
        combinedText
      );
    if (last4Match) {
      last4Hint = last4Match[1];
    }
  }

  // 4. Bank hint
  let bankHint = "";
  for (const b of KNOWN_BANKS) {
    if (b.pattern.test(`${input.cardName || ""} ${combinedText}`)) {
      bankHint = b.name;
      break;
    }
  }

  // 5. Merchant / Description
  let merchant = (input.merchant || "").trim().slice(0, 80);
  if (!merchant && combinedText) {
    const merchantMatch =
      /\b(?:en|comercio|establecimiento|beneficiario)\s*:?\s*([A-Z0-9ÁÉÍÓÚÑ][A-Za-z0-9ÁÉÍÓÚÑ\s.&'-]{2,45}?)(?=\s+(?:por|el|con|tarjeta|term|el d[ií]a|\d{2}\/\d{2}|\$)|[.,;]|$)/i.exec(
        combinedText
      );
    if (merchantMatch) {
      merchant = merchantMatch[1].trim().slice(0, 80);
    }
  }

  let description = (input.description || "").trim().slice(0, 120);
  if (!description) {
    if (merchant) {
      description = merchant;
    } else if (input.subject) {
      description = input.subject.trim().slice(0, 120);
    } else if (input.source === "apple_pay") {
      description = "Compra Apple Pay";
    } else {
      description =
        txType === "income"
          ? `Ingreso automático${bankHint ? ` ${bankHint}` : ""}`
          : `Cargo automático${bankHint ? ` ${bankHint}` : ""}`;
    }
  }

  const normalizedDate =
    (input.date && normalizeDateToken(input.date)) || getTodayIso();

  return {
    amountCents,
    type: txType,
    description,
    merchant,
    date: normalizedDate,
    last4Hint,
    bankHint,
    cardNameHint: (input.cardName || "").trim(),
  };
}

export function matchAccountForNotification(
  accounts: Account[],
  hints: {
    accountId?: number;
    last4Hint?: string;
    bankHint?: string;
    cardNameHint?: string;
    source: string;
  }
): Account | null {
  const active = accounts.filter((a) => a.is_archived === 0);
  if (active.length === 0) return null;

  if (hints.accountId) {
    const exact = active.find((a) => a.id === hints.accountId);
    if (exact) return exact;
  }

  if (hints.last4Hint) {
    const byLast4 = active.find((a) => a.last4 && a.last4 === hints.last4Hint);
    if (byLast4) return byLast4;
  }

  const cardHint = (hints.cardNameHint || "").toLowerCase().trim();
  if (cardHint) {
    const byCardName = active.find(
      (a) =>
        a.name.toLowerCase().includes(cardHint) ||
        cardHint.includes(a.name.toLowerCase()) ||
        (a.last4 && cardHint.includes(a.last4))
    );
    if (byCardName) return byCardName;
  }

  const bankHint = (hints.bankHint || "").toLowerCase().trim();
  if (bankHint) {
    const sameBank = active.filter(
      (a) =>
        a.institution.toLowerCase().includes(bankHint) ||
        a.name.toLowerCase().includes(bankHint)
    );
    if (sameBank.length > 0) {
      if (hints.source === "apple_pay") {
        return sameBank.find((a) => a.type === "credit") || sameBank[0];
      }
      return sameBank[0];
    }
  }

  return active.find((a) => a.type === "credit" || a.type === "debit") || active[0];
}
