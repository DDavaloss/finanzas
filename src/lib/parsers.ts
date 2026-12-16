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

export function parseStatementMarkdown(rawContent: string): ParsedStatementRow[] {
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
