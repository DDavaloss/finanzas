import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "finanzas.db");
const CURRENT_SCHEMA_VERSION = 12;

function getDatabasePath(): string {
  return process.env.DATABASE_PATH || DEFAULT_DB_PATH;
}

declare global {
  var __finanzasDb: Database.Database | undefined;
  var __finanzasDbSchemaVersion: number | undefined;
}

function seedDefaultCategories(db: Database.Database) {
  const findExisting = db.prepare(
    "SELECT id FROM categories WHERE name = ? AND type = ? LIMIT 1"
  );
  const insert = db.prepare(
    "INSERT INTO categories (name, type, icon, color, is_default) VALUES (?, ?, ?, ?, 1)"
  );

  const defaults: Array<[string, "expense" | "income", string, string]> = [
    ["Súper y Despensa", "expense", "shopping-cart", "#f97316"],
    ["Gasolina y Auto", "expense", "car", "#3b82f6"],
    ["Comida y Restaurantes", "expense", "utensils", "#fb923c"],
    ["Oxxo y Antojos", "expense", "coffee", "#f59e0b"],
    ["Servicios y Hogar", "expense", "home", "#8b5cf6"],
    ["Telefonía e Internet", "expense", "smartphone", "#06b6d4"],
    ["Gimnasio y Salud", "expense", "heart-pulse", "#ef4444"],
    ["Suscripciones y Apps", "expense", "repeat", "#6366f1"],
    ["Compras Online y Tiendas", "expense", "shopping-bag", "#14b8a6"],
    ["Ropa y Personal", "expense", "shirt", "#ec4899"],
    ["Viajes y Entretenimiento", "expense", "plane", "#a855f7"],
    ["Comisiones y Anualidades", "expense", "alert-circle", "#dc2626"],
    ["Otros Gastos", "expense", "tag", "#64748b"],
    ["Salario / Nómina", "income", "briefcase", "#10b981"],
    ["Rendimientos SOFIPO", "income", "trending-up", "#22c55e"],
    ["Dividendos y FIBRAs", "income", "trending-up", "#10b981"],
    ["Cashback y Bonificaciones", "income", "gift", "#06b6d4"],
    ["Freelance / Negocio", "income", "laptop", "#34d399"],
    ["Reembolsos / Terceros", "income", "rotate-ccw", "#84cc16"],
    ["Otros Ingresos", "income", "plus-circle", "#14b8a6"],
  ];

  const tx = db.transaction(() => {
    for (const row of defaults) {
      const exists = findExisting.get(row[0], row[1]);
      if (!exists) {
        insert.run(...row);
      }
    }
  });
  tx();
}

function initSchema(db: Database.Database) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      totp_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      user_agent TEXT,
      ip_address TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS login_attempts (
      ip TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('debit', 'credit', 'cash', 'savings', 'investment', 'crypto')),
      institution TEXT NOT NULL DEFAULT '',
      last4 TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'MXN',
      balance_cents INTEGER NOT NULL DEFAULT 0,
      credit_limit_cents INTEGER NOT NULL DEFAULT 0,
      cutoff_day INTEGER,
      payment_day INTEGER,
      statement_ready_days INTEGER,
      statement_checked_cycle TEXT NOT NULL DEFAULT '',
      annual_rate REAL NOT NULL DEFAULT 0,
      auto_yield INTEGER NOT NULL DEFAULT 0,
      last_yield_date TEXT NOT NULL DEFAULT '',
      exchange_rate REAL NOT NULL DEFAULT 1,
      acquired_date TEXT NOT NULL DEFAULT '',
      purchase_exchange_rate REAL NOT NULL DEFAULT 0,
      fx_updated_at TEXT NOT NULL DEFAULT '',
      annual_fee_cents INTEGER NOT NULL DEFAULT 0,
      annual_fee_month INTEGER,
      min_balance_cents INTEGER NOT NULL DEFAULT 0,
      account_role TEXT NOT NULL DEFAULT 'general',
      sort_order INTEGER NOT NULL DEFAULT 0,
      clabe TEXT NOT NULL DEFAULT '',
      account_number TEXT NOT NULL DEFAULT '',
      client_number TEXT NOT NULL DEFAULT '',
      bank_username TEXT NOT NULL DEFAULT '',
      branch_office TEXT NOT NULL DEFAULT '',
      card_image TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#3b82f6',
      is_archived INTEGER NOT NULL DEFAULT 0,
      include_in_net_worth INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
      icon TEXT NOT NULL DEFAULT 'tag',
      color TEXT NOT NULL DEFAULT '#64748b',
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS external_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_name TEXT NOT NULL,
      bank_name TEXT NOT NULL DEFAULT '',
      ref_type TEXT NOT NULL DEFAULT 'clabe' CHECK (ref_type IN ('clabe', 'card')),
      last3 TEXT NOT NULL DEFAULT '',
      clabe_ref TEXT NOT NULL DEFAULT '',
      card_ref TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#0ea5e9',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer', 'card_payment')),
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      to_account_id INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
      external_account_id INTEGER REFERENCES external_accounts(id) ON DELETE SET NULL,
      category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
      description TEXT NOT NULL,
      merchant TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      installments_total INTEGER NOT NULL DEFAULT 1,
      installments_current INTEGER NOT NULL DEFAULT 1,
      balance_delta_cents INTEGER,
      msi_active INTEGER NOT NULL DEFAULT 1,
      is_reimbursable INTEGER NOT NULL DEFAULT 0,
      reimbursement_status TEXT NOT NULL DEFAULT 'none',
      reimbursed_by TEXT NOT NULL DEFAULT '',
      reimbursed_to_account_id INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date DESC);
    CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);

    CREATE TABLE IF NOT EXISTS budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL UNIQUE REFERENCES categories(id) ON DELETE CASCADE,
      monthly_limit_cents INTEGER NOT NULL CHECK (monthly_limit_cents > 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS security_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS automation_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'general' CHECK (source IN ('apple_pay', 'sms', 'email', 'general')),
      token_hash TEXT NOT NULL UNIQUE,
      token_prefix TEXT NOT NULL,
      default_affect_balance INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_automation_tokens_hash ON automation_tokens(token_hash);

    CREATE TABLE IF NOT EXISTS automation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      raw_excerpt TEXT NOT NULL DEFAULT '',
      transaction_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  runMigrations(db);
  seedDefaultCategories(db);
}

function runMigrations(db: Database.Database) {
  const accCols = db.prepare("PRAGMA table_info(accounts)").all() as Array<{ name: string }>;
  const hasAccCol = (name: string) => accCols.some((c) => c.name === name);

  if (!hasAccCol("annual_rate")) {
    db.exec("ALTER TABLE accounts ADD COLUMN annual_rate REAL NOT NULL DEFAULT 0");
  }
  if (!hasAccCol("exchange_rate")) {
    db.exec("ALTER TABLE accounts ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1");
  }
  if (!hasAccCol("annual_fee_cents")) {
    db.exec("ALTER TABLE accounts ADD COLUMN annual_fee_cents INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasAccCol("annual_fee_month")) {
    db.exec("ALTER TABLE accounts ADD COLUMN annual_fee_month INTEGER");
  }
  if (!hasAccCol("min_balance_cents")) {
    db.exec("ALTER TABLE accounts ADD COLUMN min_balance_cents INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasAccCol("account_role")) {
    db.exec("ALTER TABLE accounts ADD COLUMN account_role TEXT NOT NULL DEFAULT 'general'");
  }
  if (!hasAccCol("sort_order")) {
    db.exec("ALTER TABLE accounts ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasAccCol("clabe")) {
    db.exec("ALTER TABLE accounts ADD COLUMN clabe TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("account_number")) {
    db.exec("ALTER TABLE accounts ADD COLUMN account_number TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("client_number")) {
    db.exec("ALTER TABLE accounts ADD COLUMN client_number TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("bank_username")) {
    db.exec("ALTER TABLE accounts ADD COLUMN bank_username TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("branch_office")) {
    db.exec("ALTER TABLE accounts ADD COLUMN branch_office TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("card_image")) {
    db.exec("ALTER TABLE accounts ADD COLUMN card_image TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("statement_ready_days")) {
    db.exec("ALTER TABLE accounts ADD COLUMN statement_ready_days INTEGER");
  }
  if (!hasAccCol("statement_checked_cycle")) {
    db.exec("ALTER TABLE accounts ADD COLUMN statement_checked_cycle TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("acquired_date")) {
    db.exec("ALTER TABLE accounts ADD COLUMN acquired_date TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("purchase_exchange_rate")) {
    db.exec("ALTER TABLE accounts ADD COLUMN purchase_exchange_rate REAL NOT NULL DEFAULT 0");
  }
  if (!hasAccCol("fx_updated_at")) {
    db.exec("ALTER TABLE accounts ADD COLUMN fx_updated_at TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("auto_yield")) {
    db.exec("ALTER TABLE accounts ADD COLUMN auto_yield INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasAccCol("last_yield_date")) {
    db.exec("ALTER TABLE accounts ADD COLUMN last_yield_date TEXT NOT NULL DEFAULT ''");
  }
  if (!hasAccCol("include_in_net_worth")) {
    db.exec("ALTER TABLE accounts ADD COLUMN include_in_net_worth INTEGER NOT NULL DEFAULT 1");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS security_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS automation_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'general' CHECK (source IN ('apple_pay', 'sms', 'email', 'general')),
      token_hash TEXT NOT NULL UNIQUE,
      token_prefix TEXT NOT NULL,
      default_affect_balance INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_automation_tokens_hash ON automation_tokens(token_hash);

    CREATE TABLE IF NOT EXISTS automation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      raw_excerpt TEXT NOT NULL DEFAULT '',
      transaction_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const txCols = db.prepare("PRAGMA table_info(transactions)").all() as Array<{ name: string }>;
  const hasTxCol = (name: string) => txCols.some((c) => c.name === name);

  if (!hasTxCol("balance_delta_cents")) {
    db.exec("ALTER TABLE transactions ADD COLUMN balance_delta_cents INTEGER");
  }
  if (!hasTxCol("msi_active")) {
    db.exec("ALTER TABLE transactions ADD COLUMN msi_active INTEGER NOT NULL DEFAULT 1");
  }
  if (!hasTxCol("is_reimbursable")) {
    db.exec("ALTER TABLE transactions ADD COLUMN is_reimbursable INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasTxCol("reimbursement_status")) {
    db.exec("ALTER TABLE transactions ADD COLUMN reimbursement_status TEXT NOT NULL DEFAULT 'none'");
  }
  if (!hasTxCol("reimbursed_by")) {
    db.exec("ALTER TABLE transactions ADD COLUMN reimbursed_by TEXT NOT NULL DEFAULT ''");
  }
  if (!hasTxCol("reimbursed_to_account_id")) {
    db.exec("ALTER TABLE transactions ADD COLUMN reimbursed_to_account_id INTEGER");
  }
  if (!hasTxCol("source")) {
    db.exec("ALTER TABLE transactions ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'");
  }
  if (!hasTxCol("external_account_id")) {
    db.exec("ALTER TABLE transactions ADD COLUMN external_account_id INTEGER");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS external_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_name TEXT NOT NULL,
      bank_name TEXT NOT NULL DEFAULT '',
      ref_type TEXT NOT NULL DEFAULT 'clabe' CHECK (ref_type IN ('clabe', 'card')),
      last3 TEXT NOT NULL DEFAULT '',
      clabe_ref TEXT NOT NULL DEFAULT '',
      card_ref TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#0ea5e9',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const extCols = db.prepare("PRAGMA table_info(external_accounts)").all() as Array<{ name: string }>;
  const hasExtCol = (name: string) => extCols.some((c) => c.name === name);
  if (!hasExtCol("clabe_ref")) {
    db.exec("ALTER TABLE external_accounts ADD COLUMN clabe_ref TEXT NOT NULL DEFAULT ''");
  }
  if (!hasExtCol("card_ref")) {
    db.exec("ALTER TABLE external_accounts ADD COLUMN card_ref TEXT NOT NULL DEFAULT ''");
  }
  if (!hasExtCol("color")) {
    db.exec("ALTER TABLE external_accounts ADD COLUMN color TEXT NOT NULL DEFAULT '#0ea5e9'");
  }
  db.exec(`
    UPDATE external_accounts
    SET clabe_ref = last3
    WHERE clabe_ref = '' AND card_ref = '' AND ref_type = 'clabe' AND last3 != '';
    UPDATE external_accounts
    SET card_ref = last3
    WHERE clabe_ref = '' AND card_ref = '' AND ref_type = 'card' AND last3 != '';
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS automation_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'general' CHECK (source IN ('apple_pay', 'sms', 'email', 'general')),
      token_hash TEXT NOT NULL UNIQUE,
      token_prefix TEXT NOT NULL,
      default_affect_balance INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_automation_tokens_hash ON automation_tokens(token_hash);

    CREATE TABLE IF NOT EXISTS automation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      raw_excerpt TEXT NOT NULL DEFAULT '',
      transaction_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS investment_positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      ticker TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      asset_type TEXT NOT NULL DEFAULT 'etf' CHECK (asset_type IN ('stock', 'etf', 'fibra', 'smart_cash', 'bond', 'other')),
      currency TEXT NOT NULL DEFAULT 'MXN',
      shares REAL NOT NULL DEFAULT 0,
      avg_cost_cents INTEGER NOT NULL DEFAULT 0,
      current_price_cents INTEGER NOT NULL DEFAULT 0,
      annual_dividend_yield REAL NOT NULL DEFAULT 0,
      acquired_date TEXT NOT NULL DEFAULT '',
      price_updated_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_investment_positions_account ON investment_positions(account_id);

    CREATE TABLE IF NOT EXISTS investment_dividends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      position_id INTEGER REFERENCES investment_positions(id) ON DELETE SET NULL,
      ticker TEXT NOT NULL,
      gross_amount_cents INTEGER NOT NULL,
      tax_withheld_cents INTEGER NOT NULL DEFAULT 0,
      net_amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'MXN',
      pay_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_investment_dividends_date ON investment_dividends(pay_date DESC);
  `);
}

export function getDb(): Database.Database {
  if (!global.__finanzasDb) {
    const dbPath = getDatabasePath();
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const db = new Database(dbPath);
    initSchema(db);
    global.__finanzasDb = db;
    global.__finanzasDbSchemaVersion = CURRENT_SCHEMA_VERSION;
  } else if (global.__finanzasDbSchemaVersion !== CURRENT_SCHEMA_VERSION) {
    runMigrations(global.__finanzasDb);
    seedDefaultCategories(global.__finanzasDb);
    global.__finanzasDbSchemaVersion = CURRENT_SCHEMA_VERSION;
  }
  return global.__finanzasDb;
}
