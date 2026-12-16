const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('../utils/security');

function initDatabase(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      phone TEXT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'manager', 'employee')),
      is_active INTEGER NOT NULL DEFAULT 1,
      token_version INTEGER NOT NULL DEFAULT 1,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Clothes',
      unit_price REAL NOT NULL CHECK(unit_price >= 0),
      tax_rate REAL NOT NULL DEFAULT 0 CHECK(tax_rate >= 0 AND tax_rate <= 100),
      stock_qty INTEGER NOT NULL DEFAULT 0 CHECK(stock_qty >= 0),
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT 'Walk-in Customer',
      phone TEXT NOT NULL UNIQUE,
      email TEXT NULL,
      loyalty_points INTEGER NOT NULL DEFAULT 0 CHECK(loyalty_points >= 0),
      total_spent REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NULL REFERENCES customers(id),
      cashier_id INTEGER NOT NULL REFERENCES users(id),
      sold_by_id INTEGER NOT NULL REFERENCES users(id),
      subtotal REAL NOT NULL,
      fixed_discount_applied INTEGER NOT NULL DEFAULT 0,
      fixed_discount_percent REAL NOT NULL DEFAULT 0,
      fixed_discount_amount REAL NOT NULL DEFAULT 0,
      family_discount_type TEXT NOT NULL DEFAULT 'NONE' CHECK(family_discount_type IN ('NONE', 'CASH', 'PERCENT')),
      family_discount_value REAL NOT NULL DEFAULT 0,
      family_discount_amount REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      loyalty_points_redeemed INTEGER NOT NULL DEFAULT 0,
      loyalty_discount_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      amount_paid REAL NOT NULL,
      change_given REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL CHECK(payment_method IN ('CASH', 'CARD', 'UPI', 'SPLIT')),
      loyalty_points_earned INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK(status IN ('COMPLETED', 'PARTIAL_RETURN', 'RETURNED')),
      reprint_count INTEGER NOT NULL DEFAULT 0,
      last_reprinted_at TEXT NULL,
      notes TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS bill_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      item_code_snapshot TEXT NOT NULL,
      product_name_snapshot TEXT NOT NULL,
      unit_price REAL NOT NULL,
      tax_rate REAL NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      returned_qty INTEGER NOT NULL DEFAULT 0 CHECK(returned_qty >= 0),
      line_discount REAL NOT NULL DEFAULT 0,
      line_tax REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_purchase_returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_number TEXT NOT NULL UNIQUE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      item_code_snapshot TEXT NOT NULL,
      item_name_snapshot TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      unit_price REAL NOT NULL CHECK(unit_price >= 0),
      total_amount REAL NOT NULL CHECK(total_amount >= 0),
      supplier_name TEXT NULL,
      reason TEXT NOT NULL,
      processed_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS loyalty_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL REFERENCES customers(id),
      bill_id INTEGER NULL REFERENCES bills(id),
      type TEXT NOT NULL CHECK(type IN ('EARN', 'REDEEM', 'REPRINT_ADJUST', 'MANUAL_ADJUST')),
      points INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      description TEXT NOT NULL,
      created_by INTEGER NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NULL REFERENCES users(id),
      username TEXT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NULL,
      details TEXT NULL,
      ip_address TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_bills_created_at ON bills(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bills_sold_by ON bills(sold_by_id);
    CREATE INDEX IF NOT EXISTS idx_bills_customer_id ON bills(customer_id);
    CREATE INDEX IF NOT EXISTS idx_bill_items_bill_id ON bill_items(bill_id);
    CREATE INDEX IF NOT EXISTS idx_products_item_code ON products(item_code);
    CREATE INDEX IF NOT EXISTS idx_stock_returns_created ON stock_purchase_returns(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_loyalty_customer_id ON loyalty_transactions(customer_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
  `);

  seedInitialData(db);
  return db;
}

function seedInitialData(db) {
  const defaultSettings = {
    store_name: 'Vastra Cloth House',
    store_address: 'Main Bazaar Road, Near Clock Tower',
    store_phone: '+91 98765 43210',
    store_tax_id: 'GSTIN-09AAACV1234F1Z5',
    currency_symbol: '₹',
    loyalty_earn_spend_unit: '1000',
    loyalty_earn_points_per_unit: '10',
    loyalty_point_value: '1',
    loyalty_max_redeem_percent: '100',
    fixed_discount_percent: '20',
    receipt_footer: 'Thank you for shopping with us! Visit again.'
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, value] of Object.entries(defaultSettings)) {
    insertSetting.run(key, value);
  }

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (username, full_name, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)'
    );
    insertUser.run('admin', 'Shop Owner (Admin)', '9876500001', hashPassword('Admin@123'), 'admin');
    insertUser.run('manager', 'Floor Manager', '9876500002', hashPassword('Manager@123'), 'manager');
    insertUser.run('rahul', 'Rahul Sharma (Sales)', '9876500003', hashPassword('Emp@1234'), 'employee');
    insertUser.run('priya', 'Priya Verma (Sales)', '9876500004', hashPassword('Emp@1234'), 'employee');
  }

  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const insertProduct = db.prepare(
      'INSERT INTO products (item_code, name, category, unit_price, tax_rate, stock_qty, low_stock_threshold) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const sampleClothes = [
      ['1001', "Men's Cotton Formal Shirt", 'Shirts', 899, 0, 35, 6],
      ['1002', 'Slim Fit Denim Jeans', 'Jeans', 1499, 0, 28, 5],
      ['1003', "Women's Embroidered Kurti", 'Ethnic', 1199, 0, 24, 5],
      ['1004', 'Banarasi Silk Saree', 'Sarees', 3499, 0, 12, 3],
      ['1005', 'Round Neck Polo T-Shirt', 'T-Shirts', 599, 0, 45, 8],
      ['1006', 'Kids Festive Kurta Set', 'Kids', 999, 0, 20, 4],
      ['1007', 'Cotton Palazzo Pants', 'Bottoms', 649, 0, 30, 6],
      ['1008', 'Winter Woollen Sweater', 'Winterwear', 1799, 0, 16, 4]
    ];
    for (const p of sampleClothes) {
      insertProduct.run(...p);
    }
  }

  const customerCount = db.prepare('SELECT COUNT(*) AS count FROM customers').get().count;
  if (customerCount === 0) {
    const insertCustomer = db.prepare(
      'INSERT INTO customers (name, phone, email, loyalty_points, total_spent) VALUES (?, ?, ?, ?, ?)'
    );
    insertCustomer.run('Rohan Gupta', '9811122233', null, 20, 2200);
    insertCustomer.run('Sunita Devi', '9822233344', null, 30, 3499);
    insertCustomer.run('Amit Patel', '9833344455', null, 10, 1199);
  }
}

function runTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}

function getSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

module.exports = { initDatabase, runTransaction, getSettingsMap };
