import Database from "better-sqlite3";

interface CategoryRow {
  id: number;
  name: string;
  type: "expense" | "income";
}

const EXPENSE_RULES: Array<{ category: string; keywords: RegExp }> = [
  {
    category: "Telefonía e Internet",
    keywords: /\b(total\s*play|telmex|izzi|megacable|telcel|at&t|att|movistar|ba[ií]t|pillofon|axtel|starlink|bromovil|telefonia)\b/i,
  },
  {
    category: "Servicios y Hogar",
    keywords: /\b(cfe|comision federal|agua|japac|sacmex|siapa|naturgy|gas natural|predial|mantenimiento|renta|hipoteca|luz)\b/i,
  },
  {
    category: "Súper y Despensa",
    keywords: /\b(costco(?!\s*gas)|walmart|wal\s*mart|soriana|chedraui|heb|h-e-b|la comer|city market|sams|sam's|bodega aurrera|aurrera|fresko|superama|supermercado|calimax|ley|abts|super\s*fuerte|superfue|la playa)\b/i,
  },
  {
    category: "Oxxo y Antojos",
    keywords: /\b(oxxo(?!\s*gas)|7-eleven|7eleven|seven eleven|7 eleven|circle k|kiosko|modelorama|six)\b/i,
  },
  {
    category: "Gasolina y Auto",
    keywords: /\b(pemex|mobil|shell|bp|oxxo gas|g500|repsol|gasolinera|gas el palomar|gas martin|gasolin real|costco gas|estacion de servicio|serv bacalar|es costa calida|estacion chiquila|refac|metrotap|uber|didi|indrive|cabify|estacionamiento|estac|park|caseta|capufe|tag|pase|televia|autozone|llanta|taller|verificacion)\b/i,
  },
  {
    category: "Comida y Restaurantes",
    keywords: /\b(starbucks|mcdonald|burger king|carls jr|carl's|kfc|pizza|dominos|little caesars|taco|taco fish|vips|toks|sanborns|wings|chilis|applebees|italianis|sushi|rappi|uber eats|didi food|cafe|cafeteria|restaurante|restautante|pipiolo|mitpolo|marisa|yogen fruz|panaderia|pasteleria|el globo)\b/i,
  },
  {
    category: "Gimnasio y Salud",
    keywords: /\b(farmacia|f ahorro|farmacia del ahorro|farm simi|far guad|tda nat|guadalajara|benavides|san pablo|similares|smart fit|smartfit|sports world|gym|gimnasio|doctor|medico|hospital|clinica|laboratorio|salud digna|dentista|optica)\b/i,
  },
  {
    category: "Suscripciones y Apps",
    keywords: /\b(netflix|spotify|apple\.com|apple bill|icloud|google one|youtube|disney|hbo|max|prime video|paramount|chatgpt|openai|claude|microsoft|adobe|dropbox|patreon)\b/i,
  },
  {
    category: "Compras Online y Tiendas",
    keywords: /\b(amazon|amzn|mercado libre|mercadolibre|merpago|meli|shein|temu|aliexpress|liverpool|palacio de hierro|sears|coppel|elektra|home depot|office depot|best buy|steren|digitalife|envato|pf punto sur|cna centro|ikea)\b/i,
  },
  {
    category: "Ropa y Personal",
    keywords: /\b(zara|h&m|bershka|pull&bear|pull and bear|nike|adidas|puma|uniqlo|stradivarius|suburbia|innovasport|peluqueria|barberia|estetica|sephora)\b/i,
  },
  {
    category: "Viajes y Entretenimiento",
    keywords: /\b(cinepolis|cinemex|ticketmaster|boletia|aeromexico|volaris|viva aerobus|vivaaerobus|kiwi\.com|airbnb|booking|hotel|xbox|playstation|nintendo|steam)\b/i,
  },
  {
    category: "Comisiones y Anualidades",
    keywords: /\b(comision administracion|iva comision|comision|anualidad|manejo de cuenta|cargo por|interes|intereses|seguro tarjeta|membresia)\b/i,
  },
];

const INCOME_RULES: Array<{ category: string; keywords: RegExp }> = [
  {
    category: "Dividendos y FIBRAs",
    keywords: /\b(dividendo|dividendos|distribucion fibra|fibra|reembolso de capital|gbm)\b/i,
  },
  {
    category: "Rendimientos SOFIPO",
    keywords: /\b(rendimiento|interes ganado|intereses|gat|openbank|nu|cajita|cetes|smart\s*cash)\b/i,
  },
  {
    category: "Cashback y Bonificaciones",
    keywords: /\b(cashback|bonificacion|iva on bonus|devolucion|recompensa|puntos)\b/i,
  },
  {
    category: "Salario / Nómina",
    keywords: /\b(nomina|quincena|sueldo|salario|pago nomina)\b/i,
  },
  {
    category: "Reembolsos / Terceros",
    keywords: /\b(reembolso|transferencia recibida|spei recibido)\b/i,
  },
];

export function suggestCategory(
  db: Database.Database,
  description: string,
  merchant: string,
  txType: "expense" | "income" | "transfer" | "card_payment"
): { categoryId: number | null; categoryName: string | null } {
  if (txType !== "expense" && txType !== "income") {
    return { categoryId: null, categoryName: null };
  }

  const combined = `${description} ${merchant}`.trim();
  if (!combined) return { categoryId: null, categoryName: null };

  const categories = db
    .prepare("SELECT id, name, type FROM categories WHERE type = ?")
    .all(txType) as CategoryRow[];

  // 1. Check user's past categorized transactions for exact merchant or description match
  const normalizedToken = (merchant || description)
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");

  if (normalizedToken.length >= 4) {
    const historyRow = db
      .prepare(
        `SELECT t.category_id, c.name as category_name
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         WHERE t.type = ?
           AND t.category_id IS NOT NULL
           AND (LOWER(t.merchant) LIKE LOWER(?) OR LOWER(t.description) LIKE LOWER(?))
         ORDER BY t.date DESC, t.id DESC
         LIMIT 1`
      )
      .get(txType, `%${normalizedToken}%`, `%${normalizedToken}%`) as
      | { category_id: number; category_name: string }
      | undefined;

    if (historyRow) {
      return {
        categoryId: historyRow.category_id,
        categoryName: historyRow.category_name,
      };
    }
  }

  // 2. Match against curated Mexican keyword rules
  const rules = txType === "income" ? INCOME_RULES : EXPENSE_RULES;
  for (const rule of rules) {
    if (rule.keywords.test(combined)) {
      const cat = categories.find(
        (c) => c.name.toLowerCase() === rule.category.toLowerCase()
      );
      if (cat) {
        return { categoryId: cat.id, categoryName: cat.name };
      }
    }
  }

  return { categoryId: null, categoryName: null };
}
