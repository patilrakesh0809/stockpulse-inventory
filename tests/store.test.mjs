import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, HttpError } from '../server/db.mjs';

test('Store unit tests: inventory, POS split/discounts, partial refunds, POs, warehouses, lots, and alerts', () => {
  const store = createStore(':memory:');
  try {
    const dash0 = store.getDashboard();
    assert.equal(dash0.kpis.totalSkus, 12);
    assert.ok(dash0.kpis.totalRevenue > 0);
    assert.equal(dash0.revenueSeries.length, 14);

    // 1. Create SKU & duplicate guard
    const created = store.createProduct(
      {
        sku: 'CAM-4K-PRO',
        barcode: '890100100999',
        name: 'Studio 4K USB-C Webcam',
        category: 'Peripherals',
        unit_cost: 70,
        unit_price: 130,
        stock_qty: 10,
        reorder_level: 3,
        location: 'Aisle A-09',
      },
      'Maya Lin (Admin)'
    );
    assert.equal(created.sku, 'CAM-4K-PRO');
    assert.equal(created.stock_qty, 10);

    assert.throws(
      () => store.createProduct({ sku: 'cam-4k-pro', name: 'Dup', category: 'Peripherals', unit_cost: 10, unit_price: 20 }),
      (err) => err instanceof HttpError && err.status === 409
    );

    // 2. Lot / Serial tracking
    const lot = store.createProductLot(created.id, {
      lot_number: 'LOT-CAM-01',
      serial_number: 'SN-CAM-8801',
      qty: 2,
      warranty_expiry: '2028-11-01',
    });
    assert.equal(lot.serial_number, 'SN-CAM-8801');
    assert.equal(store.listProductLots(created.id).length, 1);

    // 3. Multi-warehouse transfer
    const warehouses = store.listWarehouses();
    assert.ok(warehouses.length >= 2);
    const trf = store.createTransfer(
      {
        product_id: created.id,
        from_warehouse_id: warehouses[0].id,
        to_warehouse_id: warehouses[1].id,
        qty: 4,
        note: 'Rebalance stock',
      },
      'Liam Vance (Manager)'
    );
    assert.equal(trf.qty, 4);
    const afterTrfProd = store.listProducts({ search: 'CAM-4K-PRO' })[0];
    const wh1 = afterTrfProd.warehouse_stocks.find((w) => w.warehouse_id === warehouses[0].id);
    const wh2 = afterTrfProd.warehouse_stocks.find((w) => w.warehouse_id === warehouses[1].id);
    assert.equal(wh1.qty, 6);
    assert.equal(wh2.qty, 4);

    // 4. Restock & negative stock guard
    const restocked = store.adjustStock(created.id, { type: 'restock', qtyDelta: 5, note: 'PO-1' }, 'Liam Vance (Manager)');
    assert.equal(restocked.stock_qty, 15);
    assert.throws(
      () => store.adjustStock(created.id, { type: 'adjustment', qtyDelta: -999 }),
      (err) => err instanceof HttpError && err.status === 400
    );

    // 5. POS sale with line-item discount + order discount + split payments
    const customers = store.listCustomers();
    // 3 * 130 = 390 - 30 line disc = 360 subtotal; -10 order disc = 350 taxable; +10% tax = 35; total = 385
    const sale = store.createSale(
      {
        customer_id: customers[0].id,
        payment_method: 'Split',
        payment_splits: [
          { method: 'Card', amount: 285 },
          { method: 'Cash', amount: 100 },
        ],
        discount: 10,
        tax_rate: 10,
        items: [{ product_id: created.id, qty: 3, discount: 30 }],
      },
      'Noah Patel (Cashier)'
    );
    assert.equal(sale.subtotal, 360);
    assert.equal(sale.discount, 10);
    assert.equal(sale.tax, 35);
    assert.equal(sale.total, 385);
    assert.equal(sale.payment_splits.length, 2);
    assert.equal(store.listProducts({ search: 'CAM-4K-PRO' })[0].stock_qty, 12);

    // 6. Partial refund (1 restocked, 1 damaged -> only +1 returned to sellable stock!)
    const partial1 = store.refundSale(
      sale.id,
      {
        reason: '1 unopened, 1 scratched',
        items: [{ sale_item_id: sale.items[0].id, qty: 1, disposition: 'restock' }],
      },
      'Liam Vance (Manager)'
    );
    assert.equal(partial1.status, 'partial_refund');
    assert.equal(store.listProducts({ search: 'CAM-4K-PRO' })[0].stock_qty, 13);

    const partial2 = store.refundSale(
      sale.id,
      {
        reason: 'Damaged unit return',
        items: [{ sale_item_id: sale.items[0].id, qty: 2, disposition: 'damaged' }],
      },
      'Liam Vance (Manager)'
    );
    assert.equal(partial2.status, 'refunded');
    // Damaged units must NOT increment sellable stock
    assert.equal(store.listProducts({ search: 'CAM-4K-PRO' })[0].stock_qty, 13);

    // 7. Purchase Orders: auto-draft & partial receive
    const drafted = store.autoDraftLowStockPOs('Liam Vance (Manager)');
    assert.ok(drafted.length >= 1);
    const po = drafted[0];
    assert.equal(po.status, 'draft');
    const orderedPo = store.updatePurchaseOrderStatus(po.id, 'ordered');
    assert.equal(orderedPo.status, 'ordered');

    const firstLine = orderedPo.items[0];
    const prodBeforePo = store.listProducts({ search: firstLine.sku })[0];
    const receivedPo = store.receivePurchaseOrder(
      po.id,
      { items: [{ item_id: firstLine.id, qty: 1 }] },
      'Liam Vance (Manager)'
    );
    assert.ok(['partial', 'received'].includes(receivedPo.status));
    const prodAfterPo = store.listProducts({ search: firstLine.sku })[0];
    assert.equal(prodAfterPo.stock_qty, prodBeforePo.stock_qty + 1);

    // 8. Low-stock alert trigger when stock crosses threshold
    store.adjustStock(created.id, { type: 'adjustment', qtyDelta: -11, note: 'Bulk depletion test' });
    const alerts = store.listAlertLogs();
    assert.ok(alerts.some((a) => a.sku === 'CAM-4K-PRO' && a.event_type === 'LOW_STOCK'));

    // 9. Settings & CSV
    const updatedSettings = store.updateSettings({ currency: 'EUR', locale: 'de-DE', default_tax_rate: '19' });
    assert.equal(updatedSettings.currency, 'EUR');
    assert.ok(store.exportCsv('movements').includes('Warehouse'));
  } finally {
    store.close();
  }
});

test('Migration from v1 schema updates CHECK constraints without losing data', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const tmpDb = path.join(os.tmpdir(), `stockpulse-v1-mig-${Date.now()}.db`);

  const legacy = new DatabaseSync(tmpDb);
  legacy.exec(`
    CREATE TABLE suppliers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, contact_name TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '', lead_time_days INTEGER DEFAULT 5, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE products (id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT NOT NULL UNIQUE, barcode TEXT DEFAULT '', name TEXT NOT NULL, category TEXT NOT NULL, supplier_id INTEGER, unit_cost REAL NOT NULL, unit_price REAL NOT NULL, stock_qty INTEGER NOT NULL, reorder_level INTEGER NOT NULL, location TEXT DEFAULT '', updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT DEFAULT '', phone TEXT DEFAULT '', company TEXT DEFAULT '', total_spent REAL DEFAULT 0, orders_count INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE sales (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL UNIQUE, customer_id INTEGER, customer_name TEXT DEFAULT 'Walk-in', payment_method TEXT DEFAULT 'Card', subtotal REAL NOT NULL, discount REAL DEFAULT 0, tax REAL DEFAULT 0, total REAL NOT NULL, profit REAL DEFAULT 0, status TEXT DEFAULT 'completed' CHECK (status IN ('completed', 'refunded')), notes TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE sale_items (id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL, product_id INTEGER, sku TEXT NOT NULL, product_name TEXT NOT NULL, qty INTEGER NOT NULL, unit_price REAL NOT NULL, unit_cost REAL NOT NULL, line_total REAL NOT NULL);
    CREATE TABLE stock_movements (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, sku TEXT NOT NULL, product_name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('sale', 'restock', 'adjustment', 'refund', 'initial')), qty_delta INTEGER NOT NULL, balance_after INTEGER NOT NULL, reference TEXT DEFAULT '', note TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now')));
    INSERT INTO products (sku, name, category, unit_cost, unit_price, stock_qty, reorder_level) VALUES ('LEG-1', 'Legacy SKU', 'General', 10, 20, 15, 5);
  `);
  legacy.close();

  const migrated = createStore(tmpDb);
  try {
    const whs = migrated.listWarehouses();
    const prod = migrated.listProducts({ search: 'LEG-1' })[0];
    assert.equal(prod.stock_qty, 15);
    const trf = migrated.createTransfer({ product_id: prod.id, from_warehouse_id: whs[0].id, to_warehouse_id: whs[1].id, qty: 2 });
    assert.equal(trf.qty, 2);
    const sale = migrated.createSale({ payment_method: 'Card', discount: 0, tax_rate: 0, items: [{ product_id: prod.id, qty: 2 }] });
    const partial = migrated.refundSale(sale.id, { items: [{ sale_item_id: sale.items[0].id, qty: 1, disposition: 'restock' }] });
    assert.equal(partial.status, 'partial_refund');
  } finally {
    migrated.close();
    fs.rmSync(tmpDb, { force: true });
    fs.rmSync(`${tmpDb}-wal`, { force: true });
    fs.rmSync(`${tmpDb}-shm`, { force: true });
  }
});
