export const BANK_COLOR_RULES: Array<{ pattern: RegExp; color: string }> = [
  { pattern: /\b(banamex|citibanamex|costco)\b/i, color: "#00529B" },
  { pattern: /\bbanorte\b/i, color: "#C8102E" },
  { pattern: /\bsantander\b/i, color: "#EC0000" },
  { pattern: /\bbbva\b/i, color: "#001391" },
  { pattern: /\bhsbc\b/i, color: "#DB0011" },
  { pattern: /\b(openbank|open)\b/i, color: "#E60028" },
  { pattern: /\bbitso\b/i, color: "#5B2EFF" },
  { pattern: /(mercado\s*pago|mercadopago|mercado\s*libre|mercadolibre)/i, color: "#009EE3" },
  { pattern: /\b(nu|nubank)\b/i, color: "#820AD1" },
  { pattern: /\bpaypal\b/i, color: "#003087" },
  { pattern: /\brevolut\b/i, color: "#000000" },
  { pattern: /\bactinver\b/i, color: "#003366" },
  { pattern: /\bscotiabank\b/i, color: "#EC111A" },
  { pattern: /\binbursa\b/i, color: "#003B71" },
  { pattern: /\b(azteca|banco\s*azteca)\b/i, color: "#006341" },
  { pattern: /\bbancoppel\b/i, color: "#0055A5" },
  { pattern: /\b(hey|hey\s*banco)\b/i, color: "#111827" },
  { pattern: /\b(gbm|gbm\+|smart\s*cash)\b/i, color: "#141414" },
  { pattern: /\b(cetes|cetesdirecto)\b/i, color: "#8B1C3D" },
  { pattern: /\bfintual\b/i, color: "#005AD6" },
  { pattern: /\bkuspit\b/i, color: "#1E3A8A" },
];

export function detectBankColor(institution: string, fallbackName = ""): string | null {
  const sources = [institution.trim(), fallbackName.trim()];
  for (const text of sources) {
    if (!text) continue;
    for (const entry of BANK_COLOR_RULES) {
      if (entry.pattern.test(text)) {
        return entry.color;
      }
    }
  }
  return null;
}

export function getExternalBankColor(bankName: string, savedColor?: string | null): string {
  const detected = detectBankColor(bankName);
  if (detected) return detected;
  if (savedColor && /^#[0-9a-fA-F]{6}$/.test(savedColor)) {
    return savedColor;
  }
  return "#0ea5e9";
}

function formatSingleRef(kind: "CLABE" | "Tarjeta", rawValue: string): string {
  const clean = rawValue.trim();
  const digitsOnly = clean.replace(/\D/g, "");
  if (kind === "CLABE" && digitsOnly.length === 18 && !clean.includes("/")) {
    return `CLABE ••••${digitsOnly.slice(-4)}`;
  }
  if (kind === "Tarjeta" && digitsOnly.length >= 15 && digitsOnly.length <= 16 && !clean.includes("/")) {
    return `Tarjeta ••••${digitsOnly.slice(-4)}`;
  }
  return `${kind} **${clean}`;
}

export function formatExternalRefLabel(params: {
  clabeRef?: string | null;
  cardRef?: string | null;
  refType?: string | null;
  last3?: string | null;
}): string {
  const clabe = (params.clabeRef || "").trim();
  const card = (params.cardRef || "").trim();

  // Prioritize CLABE first
  if (clabe) {
    return formatSingleRef("CLABE", clabe);
  }
  if (card) {
    return formatSingleRef("Tarjeta", card);
  }
  const legacy = (params.last3 || "").trim();
  if (legacy) {
    return `${params.refType === "card" ? "Tarjeta" : "CLABE"} **${legacy}`;
  }
  return "";
}
