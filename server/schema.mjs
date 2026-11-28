/**
 * Initializes all SQLite tables and applies additive migrations for existing DB files.
 */
export function initSchema(db) {
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'cashier')),
      pin TEXT NOT NULL DEFAULT '1111',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS warehouses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      lead_time_days INTEGER NOT NULL DEFAULT 5,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      barcode TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
      unit_price REAL NOT NULL CHECK (unit_price >= 0),
      stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
      reorder_level INTEGER NOT NULL DEFAULT 10 CHECK (reorder_level >= 0),
      location TEXT NOT NULL DEFAULT 'Main Warehouse',
      track_serials INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_stocks (
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
      qty INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
      bin_location TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (product_id, warehouse_id)
    );

    CREATE TABLE IF NOT EXISTS product_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
      lot_number TEXT NOT NULL DEFAULT '',
      serial_number TEXT NOT NULL DEFAULT '',
      qty INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 0),
      warranty_expiry TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS warehouse_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transfer_no TEXT NOT NULL UNIQUE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku TEXT NOT NULL,
      product_name TEXT NOT NULL,
      from_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
      to_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
      qty INTEGER NOT NULL CHECK (qty > 0),
      performed_by TEXT NOT NULL DEFAULT 'System',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      total_spent REAL NOT NULL DEFAULT 0,
      orders_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_no TEXT NOT NULL UNIQUE,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
      warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
      payment_method TEXT NOT NULL DEFAULT 'Card',
      payment_splits TEXT NOT NULL DEFAULT '[]',
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      tax REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      profit REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'partial_refund', 'refunded')),
      performed_by TEXT NOT NULL DEFAULT 'Maya Lin (Admin)',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      sku TEXT NOT NULL,
      product_name TEXT NOT NULL,
      qty INTEGER NOT NULL CHECK (qty > 0),
      qty_refunded INTEGER NOT NULL DEFAULT 0 CHECK (qty_refunded >= 0),
      unit_price REAL NOT NULL,
      unit_cost REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
      sku TEXT NOT NULL,
      product_name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('sale', 'restock', 'adjustment', 'refund', 'damaged_return', 'transfer_out', 'transfer_in', 'po_receive', 'initial')),
      qty_delta INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      reference TEXT NOT NULL DEFAULT '',
      performed_by TEXT NOT NULL DEFAULT 'System',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_number TEXT NOT NULL UNIQUE,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      supplier_name TEXT NOT NULL,
      warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'partial', 'received', 'cancelled')),
      expected_date TEXT NOT NULL DEFAULT '',
      total_cost REAL NOT NULL DEFAULT 0,
      performed_by TEXT NOT NULL DEFAULT 'System',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS purchase_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      sku TEXT NOT NULL,
      product_name TEXT NOT NULL,
      qty_ordered INTEGER NOT NULL CHECK (qty_ordered > 0),
      qty_received INTEGER NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
      unit_cost REAL NOT NULL CHECK (unit_cost >= 0)
    );

    CREATE TABLE IF NOT EXISTS alert_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      webhook_url TEXT NOT NULL DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT 'logged',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe additive migrations for older stockpulse.db instances
  ensureColumn(db, 'products', 'track_serials', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'sales', 'warehouse_id', 'INTEGER');
  ensureColumn(db, 'sales', 'payment_splits', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'sales', 'performed_by', "TEXT NOT NULL DEFAULT 'Maya Lin (Admin)'");
  ensureColumn(db, 'sale_items', 'qty_refunded', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'sale_items', 'discount_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'stock_movements', 'warehouse_id', 'INTEGER');
  ensureColumn(db, 'stock_movements', 'performed_by', "TEXT NOT NULL DEFAULT 'System'");

  migrateTableConstraints(db);
}

function migrateTableConstraints(db) {
  const salesMeta = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sales'`).get();
  const needsSalesRebuild = salesMeta?.sql && !salesMeta.sql.includes("'partial_refund'");

  const movesMeta = db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'stock_movements'`).get();
  const needsMovesRebuild = movesMeta?.sql && !movesMeta.sql.includes("'po_receive'");

  if (!needsSalesRebuild && !needsMovesRebuild) return;

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE;');
  try {
    if (needsSalesRebuild) {
      db.exec(`
        CREATE TABLE sales_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          invoice_no TEXT NOT NULL UNIQUE,
          customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
          warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
          payment_method TEXT NOT NULL DEFAULT 'Card',
          payment_splits TEXT NOT NULL DEFAULT '[]',
          subtotal REAL NOT NULL,
          discount REAL NOT NULL DEFAULT 0,
          tax REAL NOT NULL DEFAULT 0,
          total REAL NOT NULL,
          profit REAL NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'partial_refund', 'refunded')),
          performed_by TEXT NOT NULL DEFAULT 'Maya Lin (Admin)',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO sales_new (id, invoice_no, customer_id, customer_name, warehouse_id, payment_method, payment_splits, subtotal, discount, tax, total, profit, status, performed_by, notes, created_at)
        SELECT id, invoice_no, customer_id, customer_name, warehouse_id, payment_method, payment_splits, subtotal, discount, tax, total, profit, status, performed_by, notes, created_at FROM sales;
        DROP TABLE sales;
        ALTER TABLE sales_new RENAME TO sales;
      `);
    }

    if (needsMovesRebuild) {
      db.exec(`
        CREATE TABLE stock_movements_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
          warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
          sku TEXT NOT NULL,
          product_name TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('sale', 'restock', 'adjustment', 'refund', 'damaged_return', 'transfer_out', 'transfer_in', 'po_receive', 'initial')),
          qty_delta INTEGER NOT NULL,
          balance_after INTEGER NOT NULL,
          reference TEXT NOT NULL DEFAULT '',
          performed_by TEXT NOT NULL DEFAULT 'System',
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO stock_movements_new (id, product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note, created_at)
        SELECT id, product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note, created_at FROM stock_movements;
        DROP TABLE stock_movements;
        ALTER TABLE stock_movements_new RENAME TO stock_movements;
      `);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
