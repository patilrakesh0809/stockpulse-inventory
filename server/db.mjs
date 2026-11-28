import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { daysFromNow, HttpError, round2, toCsv } from './errors.mjs';
import { initSchema } from './schema.mjs';
import { seedDatabase } from './seed.mjs';

export { HttpError };

/**
 * Creates a SQLite-backed store supporting multi-warehouse inventory, lot/serial tracking,
 * purchase orders, POS sales with split payments/line discounts, partial refunds, RBAC, and webhooks.
 */
export function createStore(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  initSchema(db);

  let txDepth = 0;

  function runInTransaction(fn) {
    const sp = `sp_${txDepth}`;
    if (txDepth === 0) {
      db.exec('BEGIN IMMEDIATE');
    } else {
      db.exec(`SAVEPOINT ${sp}`);
    }
    txDepth += 1;
    try {
      const result = fn();
      txDepth -= 1;
      if (txDepth === 0) {
        db.exec('COMMIT');
      } else {
        db.exec(`RELEASE SAVEPOINT ${sp}`);
      }
      return result;
    } catch (err) {
      txDepth -= 1;
      if (txDepth === 0) {
        db.exec('ROLLBACK');
      } else {
        db.exec(`ROLLBACK TO SAVEPOINT ${sp}`);
        db.exec(`RELEASE SAVEPOINT ${sp}`);
      }
      throw err;
    }
  }

  seedDatabase(db, runInTransaction);

  function getDefaultWarehouseId() {
    const wh =
      db.prepare('SELECT id FROM warehouses WHERE is_default = 1 LIMIT 1').get() ||
      db.prepare('SELECT id FROM warehouses ORDER BY id ASC LIMIT 1').get();
    return wh ? wh.id : null;
  }

  function getSettingsMap() {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  function emitLowStockAlertIfNeeded(product, prevQty) {
    if (product.stock_qty > product.reorder_level) return;
    if (prevQty <= product.reorder_level && product.stock_qty === prevQty) return;

    const settings = getSettingsMap();
    const webhookUrl = (settings.low_stock_webhook_url || '').trim();
    const eventType = product.stock_qty === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK';
    const message = `${eventType}: ${product.sku} (${product.name}) dropped to ${product.stock_qty} units (reorder threshold: ${product.reorder_level}).`;

    const res = db
      .prepare(
        `INSERT INTO alert_logs (event_type, sku, message, webhook_url, delivery_status)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(eventType, product.sku, message, webhookUrl, webhookUrl ? 'pending' : 'logged');

    const alertId = Number(res.lastInsertRowid);
    if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
      dispatchWebhookAsync(alertId, webhookUrl, {
        event: eventType,
        sku: product.sku,
        product_name: product.name,
        stock_qty: product.stock_qty,
        reorder_level: product.reorder_level,
        message,
        timestamp: new Date().toISOString(),
      });
    }
  }

  function dispatchWebhookAsync(alertId, url, payload) {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    })
      .then((resp) => {
        try {
          db.prepare('UPDATE alert_logs SET delivery_status = ? WHERE id = ?').run(
            resp.ok ? `sent (${resp.status})` : `failed (${resp.status})`,
            alertId
          );
        } catch {
          // ignore if store closed during test teardown
        }
      })
      .catch(() => {
        try {
          db.prepare('UPDATE alert_logs SET delivery_status = ? WHERE id = ?').run('failed (network)', alertId);
        } catch {
          // ignore if store closed
        }
      });
  }

  function attachWarehouseStocks(products) {
    if (products.length === 0) return products;
    const stockRows = db
      .prepare(
        `SELECT ps.product_id, ps.warehouse_id, ps.qty, ps.bin_location, w.code AS warehouse_code, w.name AS warehouse_name
         FROM product_stocks ps
         JOIN warehouses w ON w.id = ps.warehouse_id
         ORDER BY w.is_default DESC, w.id ASC`
      )
      .all();

    const byProd = new Map();
    for (const row of stockRows) {
      if (!byProd.has(row.product_id)) byProd.set(row.product_id, []);
      byProd.get(row.product_id).push(row);
    }

    const lotCounts = db
      .prepare(`SELECT product_id, COUNT(*) AS lot_count FROM product_lots GROUP BY product_id`)
      .all();
    const lotMap = new Map(lotCounts.map((r) => [r.product_id, r.lot_count]));

    return products.map((p) => ({
      ...p,
      warehouse_stocks: byProd.get(p.id) || [],
      lots_count: lotMap.get(p.id) || 0,
    }));
  }

  function getProductById(id) {
    const row = db
      .prepare(
        `SELECT p.*, COALESCE(s.name, 'Unassigned') AS supplier_name
         FROM products p
         LEFT JOIN suppliers s ON p.supplier_id = s.id
         WHERE p.id = ?`
      )
      .get(id);
    return row ? attachWarehouseStocks([row])[0] : null;
  }

  function listProducts({ search = '', category = '', stockStatus = 'all' } = {}) {
    const rows = db
      .prepare(
        `SELECT p.*, COALESCE(s.name, 'Unassigned') AS supplier_name
         FROM products p
         LEFT JOIN suppliers s ON p.supplier_id = s.id
         ORDER BY p.id DESC`
      )
      .all();

    const q = search.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (q) {
        const hay = `${row.sku} ${row.name} ${row.barcode} ${row.category} ${row.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (category && category !== 'All' && row.category !== category) return false;
      if (stockStatus === 'out' && row.stock_qty !== 0) return false;
      if (stockStatus === 'low' && (row.stock_qty === 0 || row.stock_qty > row.reorder_level)) return false;
      if (stockStatus === 'healthy' && row.stock_qty <= row.reorder_level) return false;
      return true;
    });

    return attachWarehouseStocks(filtered);
  }

  function createProduct(payload, actor = 'System') {
    const sku = String(payload.sku || '').trim().toUpperCase();
    const name = String(payload.name || '').trim();
    const category = String(payload.category || 'General').trim();
    const barcode = String(payload.barcode || '').trim();
    const location = String(payload.location || 'Main Warehouse').trim();
    const supplierId = payload.supplier_id ? Number(payload.supplier_id) : null;
    const unitCost = Number(payload.unit_cost);
    const unitPrice = Number(payload.unit_price);
    const stockQty = Math.trunc(Number(payload.stock_qty ?? 0));
    const reorderLevel = Math.trunc(Number(payload.reorder_level ?? 10));
    const trackSerials = payload.track_serials ? 1 : 0;

    if (!sku || !name) throw new HttpError(400, 'SKU and product name are required.');
    if (!Number.isFinite(unitCost) || unitCost < 0) throw new HttpError(400, 'Unit cost must be a non-negative number.');
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new HttpError(400, 'Unit price must be a non-negative number.');
    if (!Number.isInteger(stockQty) || stockQty < 0) throw new HttpError(400, 'Initial stock must be a non-negative integer.');
    if (!Number.isInteger(reorderLevel) || reorderLevel < 0) throw new HttpError(400, 'Reorder level must be a non-negative integer.');

    const existing = db.prepare('SELECT id FROM products WHERE sku = ?').get(sku);
    if (existing) throw new HttpError(409, `SKU "${sku}" already exists.`);

    return runInTransaction(() => {
      const res = db
        .prepare(
          `INSERT INTO products (sku, barcode, name, category, supplier_id, unit_cost, unit_price, stock_qty, reorder_level, location, track_serials)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(sku, barcode, name, category, supplierId, round2(unitCost), round2(unitPrice), stockQty, reorderLevel, location, trackSerials);

      const id = Number(res.lastInsertRowid);
      const warehouses = db.prepare('SELECT id, is_default FROM warehouses').all();
      const defaultWhId = getDefaultWarehouseId();
      const insPs = db.prepare(
        `INSERT INTO product_stocks (product_id, warehouse_id, qty, bin_location) VALUES (?, ?, ?, ?)`
      );
      for (const wh of warehouses) {
        insPs.run(id, wh.id, wh.id === defaultWhId ? stockQty : 0, wh.id === defaultWhId ? location : '');
      }

      if (stockQty > 0) {
        db.prepare(
          `INSERT INTO stock_movements (product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note)
           VALUES (?, ?, ?, ?, 'initial', ?, ?, 'NEW-SKU', ?, 'Initial stock entry')`
        ).run(id, defaultWhId, sku, name, stockQty, stockQty, actor);
      }
      return getProductById(id);
    });
  }

  function updateProduct(id, payload) {
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) throw new HttpError(404, 'Product not found.');

    const sku = payload.sku !== undefined ? String(payload.sku).trim().toUpperCase() : existing.sku;
    const name = payload.name !== undefined ? String(payload.name).trim() : existing.name;
    const category = payload.category !== undefined ? String(payload.category).trim() : existing.category;
    const barcode = payload.barcode !== undefined ? String(payload.barcode).trim() : existing.barcode;
    const location = payload.location !== undefined ? String(payload.location).trim() : existing.location;
    const supplierId = payload.supplier_id !== undefined ? (payload.supplier_id ? Number(payload.supplier_id) : null) : existing.supplier_id;
    const unitCost = payload.unit_cost !== undefined ? Number(payload.unit_cost) : existing.unit_cost;
    const unitPrice = payload.unit_price !== undefined ? Number(payload.unit_price) : existing.unit_price;
    const reorderLevel = payload.reorder_level !== undefined ? Math.trunc(Number(payload.reorder_level)) : existing.reorder_level;
    const trackSerials = payload.track_serials !== undefined ? (payload.track_serials ? 1 : 0) : existing.track_serials;

    if (!sku || !name) throw new HttpError(400, 'SKU and product name are required.');
    if (!Number.isFinite(unitCost) || unitCost < 0) throw new HttpError(400, 'Invalid unit cost.');
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new HttpError(400, 'Invalid unit price.');
    if (!Number.isInteger(reorderLevel) || reorderLevel < 0) throw new HttpError(400, 'Invalid reorder level.');

    if (sku !== existing.sku) {
      const dupe = db.prepare('SELECT id FROM products WHERE sku = ? AND id != ?').get(sku, id);
      if (dupe) throw new HttpError(409, `SKU "${sku}" already exists.`);
    }

    db.prepare(
      `UPDATE products
       SET sku = ?, barcode = ?, name = ?, category = ?, supplier_id = ?, unit_cost = ?, unit_price = ?, reorder_level = ?, location = ?, track_serials = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(sku, barcode, name, category, supplierId, round2(unitCost), round2(unitPrice), reorderLevel, location, trackSerials, id);

    return getProductById(id);
  }

  function adjustWarehouseQty(productId, warehouseId, delta) {
    const whId = warehouseId || getDefaultWarehouseId();
    if (!whId) return;
    db.prepare(`INSERT OR IGNORE INTO product_stocks (product_id, warehouse_id, qty, bin_location) VALUES (?, ?, 0, '')`).run(productId, whId);
    const cur = db.prepare('SELECT qty FROM product_stocks WHERE product_id = ? AND warehouse_id = ?').get(productId, whId);
    const next = (cur?.qty || 0) + delta;
    if (next < 0) {
      throw new HttpError(400, `Insufficient stock in selected warehouse (available: ${cur?.qty || 0}).`);
    }
    db.prepare('UPDATE product_stocks SET qty = ? WHERE product_id = ? AND warehouse_id = ?').run(next, productId, whId);
  }

  function adjustStock(id, { type = 'restock', qtyDelta, note = '', reference = '', warehouse_id = null }, actor = 'System') {
    const delta = Math.trunc(Number(qtyDelta));
    if (!Number.isInteger(delta) || delta === 0) {
      throw new HttpError(400, 'Quantity adjustment must be a non-zero integer.');
    }
    if (!['restock', 'adjustment'].includes(type)) {
      throw new HttpError(400, 'Adjustment type must be "restock" or "adjustment".');
    }

    const updated = runInTransaction(() => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      if (!product) throw new HttpError(404, 'Product not found.');

      const nextQty = product.stock_qty + delta;
      if (nextQty < 0) {
        throw new HttpError(400, `Insufficient stock for ${product.sku}. Available: ${product.stock_qty}.`);
      }

      const targetWhId = warehouse_id ? Number(warehouse_id) : getDefaultWarehouseId();
      if (delta < 0) {
        // Deduct from target warehouse if possible, else distribute across warehouses
        const whRow = db.prepare('SELECT qty FROM product_stocks WHERE product_id = ? AND warehouse_id = ?').get(id, targetWhId);
        if ((whRow?.qty || 0) >= Math.abs(delta)) {
          adjustWarehouseQty(id, targetWhId, delta);
        } else {
          let rem = Math.abs(delta);
          const allWh = db.prepare('SELECT warehouse_id, qty FROM product_stocks WHERE product_id = ? AND qty > 0 ORDER BY qty DESC').all(id);
          for (const w of allWh) {
            if (rem <= 0) break;
            const take = Math.min(rem, w.qty);
            adjustWarehouseQty(id, w.warehouse_id, -take);
            rem -= take;
          }
        }
      } else {
        adjustWarehouseQty(id, targetWhId, delta);
      }

      db.prepare(`UPDATE products SET stock_qty = ?, updated_at = datetime('now') WHERE id = ?`).run(nextQty, id);

      const ref = reference.trim() || (type === 'restock' ? `PO-${Date.now().toString().slice(-6)}` : `ADJ-${Date.now().toString().slice(-6)}`);
      db.prepare(
        `INSERT INTO stock_movements (product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        targetWhId,
        product.sku,
        product.name,
        type,
        delta,
        nextQty,
        ref,
        actor,
        note.trim() || (delta > 0 ? 'Stock replenished' : 'Manual stock adjustment')
      );

      return { product: getProductById(id), prevQty: product.stock_qty };
    });

    emitLowStockAlertIfNeeded(updated.product, updated.prevQty);
    return updated.product;
  }

  function deleteProduct(id) {
    const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
    if (!existing) throw new HttpError(404, 'Product not found.');
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    return { deleted: true, id };
  }

  // ---- Warehouses, Transfers & Lots ----
  function listWarehouses() {
    return db
      .prepare(
        `SELECT w.*,
                COALESCE(SUM(ps.qty), 0) AS total_units,
                COUNT(DISTINCT CASE WHEN ps.qty > 0 THEN ps.product_id END) AS stocked_skus
         FROM warehouses w
         LEFT JOIN product_stocks ps ON ps.warehouse_id = w.id
         GROUP BY w.id
         ORDER BY w.is_default DESC, w.id ASC`
      )
      .all();
  }

  function createWarehouse(payload) {
    const code = String(payload.code || '').trim().toUpperCase();
    const name = String(payload.name || '').trim();
    const address = String(payload.address || '').trim();
    if (!code || !name) throw new HttpError(400, 'Warehouse code and name are required.');
    const existing = db.prepare('SELECT id FROM warehouses WHERE code = ?').get(code);
    if (existing) throw new HttpError(409, `Warehouse code "${code}" already exists.`);

    return runInTransaction(() => {
      const res = db
        .prepare(`INSERT INTO warehouses (code, name, address, is_default) VALUES (?, ?, ?, 0)`)
        .run(code, name, address);
      const whId = Number(res.lastInsertRowid);
      const prodIds = db.prepare('SELECT id FROM products').all();
      const insPs = db.prepare(`INSERT OR IGNORE INTO product_stocks (product_id, warehouse_id, qty, bin_location) VALUES (?, ?, 0, '')`);
      for (const p of prodIds) insPs.run(p.id, whId);
      return db.prepare(`SELECT *, 0 AS total_units, 0 AS stocked_skus FROM warehouses WHERE id = ?`).get(whId);
    });
  }

  function listTransfers() {
    return db
      .prepare(
        `SELECT t.*, fw.name AS from_warehouse_name, fw.code AS from_warehouse_code,
                tw.name AS to_warehouse_name, tw.code AS to_warehouse_code
         FROM warehouse_transfers t
         JOIN warehouses fw ON fw.id = t.from_warehouse_id
         JOIN warehouses tw ON tw.id = t.to_warehouse_id
         ORDER BY t.id DESC
         LIMIT 100`
      )
      .all();
  }

  function createTransfer(payload, actor = 'System') {
    const productId = Number(payload.product_id);
    const fromId = Number(payload.from_warehouse_id);
    const toId = Number(payload.to_warehouse_id);
    const qty = Math.trunc(Number(payload.qty));
    const note = String(payload.note || '').trim();

    if (!Number.isInteger(productId) || !Number.isInteger(fromId) || !Number.isInteger(toId)) {
      throw new HttpError(400, 'Product, source warehouse, and destination warehouse are required.');
    }
    if (fromId === toId) throw new HttpError(400, 'Source and destination warehouses must be different.');
    if (!Number.isInteger(qty) || qty <= 0) throw new HttpError(400, 'Transfer quantity must be a positive integer.');

    return runInTransaction(() => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      if (!product) throw new HttpError(404, 'Product not found.');
      const fromWh = db.prepare('SELECT * FROM warehouses WHERE id = ?').get(fromId);
      const toWh = db.prepare('SELECT * FROM warehouses WHERE id = ?').get(toId);
      if (!fromWh || !toWh) throw new HttpError(404, 'Warehouse not found.');

      const srcStock = db.prepare('SELECT qty FROM product_stocks WHERE product_id = ? AND warehouse_id = ?').get(productId, fromId);
      if (!srcStock || srcStock.qty < qty) {
        throw new HttpError(400, `Insufficient stock in ${fromWh.name} (${srcStock?.qty || 0} available).`);
      }

      adjustWarehouseQty(productId, fromId, -qty);
      adjustWarehouseQty(productId, toId, qty);

      const nextNum = db.prepare('SELECT COALESCE(MAX(id), 0) + 101 AS n FROM warehouse_transfers').get().n;
      const transferNo = `TRF-${new Date().getFullYear()}-${nextNum}`;

      const res = db
        .prepare(
          `INSERT INTO warehouse_transfers (transfer_no, product_id, sku, product_name, from_warehouse_id, to_warehouse_id, qty, performed_by, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(transferNo, productId, product.sku, product.name, fromId, toId, qty, actor, note);

      const insMove = db.prepare(
        `INSERT INTO stock_movements (product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insMove.run(productId, fromId, product.sku, product.name, 'transfer_out', -qty, product.stock_qty, transferNo, actor, `To ${toWh.code}${note ? ` · ${note}` : ''}`);
      insMove.run(productId, toId, product.sku, product.name, 'transfer_in', qty, product.stock_qty, transferNo, actor, `From ${fromWh.code}${note ? ` · ${note}` : ''}`);

      return db
        .prepare(
          `SELECT t.*, fw.name AS from_warehouse_name, fw.code AS from_warehouse_code,
                  tw.name AS to_warehouse_name, tw.code AS to_warehouse_code
           FROM warehouse_transfers t
           JOIN warehouses fw ON fw.id = t.from_warehouse_id
           JOIN warehouses tw ON tw.id = t.to_warehouse_id
           WHERE t.id = ?`
        )
        .get(Number(res.lastInsertRowid));
    });
  }

  function listProductLots(productId) {
    return db
      .prepare(
        `SELECT l.*, COALESCE(w.name, 'Unassigned') AS warehouse_name
         FROM product_lots l
         LEFT JOIN warehouses w ON w.id = l.warehouse_id
         WHERE l.product_id = ?
         ORDER BY l.id DESC`
      )
      .all(productId);
  }

  function createProductLot(productId, payload) {
    const product = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
    if (!product) throw new HttpError(404, 'Product not found.');
    const lotNumber = String(payload.lot_number || '').trim();
    const serialNumber = String(payload.serial_number || '').trim();
    const warehouseId = payload.warehouse_id ? Number(payload.warehouse_id) : getDefaultWarehouseId();
    const qty = Math.max(1, Math.trunc(Number(payload.qty || 1)));
    const warrantyExpiry = String(payload.warranty_expiry || '').trim();

    if (!lotNumber && !serialNumber) {
      throw new HttpError(400, 'Provide at least a Lot Number or Serial Number.');
    }

    const res = db
      .prepare(
        `INSERT INTO product_lots (product_id, warehouse_id, lot_number, serial_number, qty, warranty_expiry)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(productId, warehouseId, lotNumber, serialNumber, qty, warrantyExpiry);

    return db
      .prepare(
        `SELECT l.*, COALESCE(w.name, 'Unassigned') AS warehouse_name
         FROM product_lots l
         LEFT JOIN warehouses w ON w.id = l.warehouse_id
         WHERE l.id = ?`
      )
      .get(Number(res.lastInsertRowid));
  }

  // ---- Purchase Orders ----
  function getPurchaseOrder(id) {
    const po = db
      .prepare(
        `SELECT po.*, COALESCE(w.name, 'Main Warehouse') AS warehouse_name
         FROM purchase_orders po
         LEFT JOIN warehouses w ON w.id = po.warehouse_id
         WHERE po.id = ?`
      )
      .get(id);
    if (!po) throw new HttpError(404, 'Purchase order not found.');
    const items = db.prepare('SELECT * FROM purchase_order_items WHERE po_id = ?').all(id);
    return { ...po, items };
  }

  function listPurchaseOrders() {
    const pos = db
      .prepare(
        `SELECT po.*, COALESCE(w.name, 'Main Warehouse') AS warehouse_name,
                (SELECT COALESCE(SUM(qty_ordered), 0) FROM purchase_order_items WHERE po_id = po.id) AS total_ordered,
                (SELECT COALESCE(SUM(qty_received), 0) FROM purchase_order_items WHERE po_id = po.id) AS total_received
         FROM purchase_orders po
         LEFT JOIN warehouses w ON w.id = po.warehouse_id
         ORDER BY po.id DESC`
      )
      .all();
    return pos;
  }

  function createPurchaseOrder(payload, actor = 'System') {
    const supplierId = payload.supplier_id ? Number(payload.supplier_id) : null;
    const warehouseId = payload.warehouse_id ? Number(payload.warehouse_id) : getDefaultWarehouseId();
    const items = Array.isArray(payload.items) ? payload.items : [];
    const status = payload.status === 'ordered' ? 'ordered' : 'draft';
    const notes = String(payload.notes || '').trim();

    if (items.length === 0) throw new HttpError(400, 'Purchase order must include at least one SKU.');

    return runInTransaction(() => {
      let supplierName = String(payload.supplier_name || 'General Supplier').trim();
      let leadDays = 5;
      if (supplierId) {
        const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId);
        if (!sup) throw new HttpError(404, 'Supplier not found.');
        supplierName = sup.name;
        leadDays = sup.lead_time_days || 5;
      }

      const expectedDate = String(payload.expected_date || '').trim() || daysFromNow(leadDays);
      let totalCost = 0;
      const resolved = [];

      for (const raw of items) {
        const productId = Number(raw.product_id);
        const qty = Math.trunc(Number(raw.qty_ordered));
        if (!Number.isInteger(productId) || !Number.isInteger(qty) || qty <= 0) {
          throw new HttpError(400, 'Each PO line requires a valid product_id and positive qty_ordered.');
        }
        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
        if (!prod) throw new HttpError(404, `Product ${productId} not found.`);
        const unitCost = raw.unit_cost !== undefined ? Number(raw.unit_cost) : prod.unit_cost;
        totalCost = round2(totalCost + unitCost * qty);
        resolved.push({ prod, qty, unitCost: round2(unitCost) });
      }

      const nextNum = db.prepare('SELECT COALESCE(MAX(id), 0) + 2001 AS n FROM purchase_orders').get().n;
      const poNumber = `PO-${new Date().getFullYear()}-${nextNum}`;

      const poRes = db
        .prepare(
          `INSERT INTO purchase_orders (po_number, supplier_id, supplier_name, warehouse_id, status, expected_date, total_cost, performed_by, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(poNumber, supplierId, supplierName, warehouseId, status, expectedDate, totalCost, actor, notes);

      const poId = Number(poRes.lastInsertRowid);
      const insItem = db.prepare(
        `INSERT INTO purchase_order_items (po_id, product_id, sku, product_name, qty_ordered, qty_received, unit_cost)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      );
      for (const entry of resolved) {
        insItem.run(poId, entry.prod.id, entry.prod.sku, entry.prod.name, entry.qty, entry.unitCost);
      }

      return getPurchaseOrder(poId);
    });
  }

  function autoDraftLowStockPOs(actor = 'System') {
    return runInTransaction(() => {
      const lowProducts = db
        .prepare(
          `SELECT p.*, COALESCE(s.name, 'Unassigned') AS supplier_name, COALESCE(s.lead_time_days, 5) AS lead_time_days
           FROM products p
           LEFT JOIN suppliers s ON s.id = p.supplier_id
           WHERE p.stock_qty <= p.reorder_level`
        )
        .all();

      // Subtract already-open PO quantities so we don't duplicate pending orders
      const openRows = db
        .prepare(
          `SELECT poi.product_id, SUM(poi.qty_ordered - poi.qty_received) AS pending_qty
           FROM purchase_order_items poi
           JOIN purchase_orders po ON po.id = poi.po_id
           WHERE po.status IN ('draft', 'ordered', 'partial')
           GROUP BY poi.product_id`
        )
        .all();
      const pendingMap = new Map(openRows.map((r) => [r.product_id, r.pending_qty]));

      const grouped = new Map();
      for (const p of lowProducts) {
        const pending = pendingMap.get(p.id) || 0;
        const targetStock = Math.max(p.reorder_level * 2, p.reorder_level + 6);
        const needed = targetStock - (p.stock_qty + pending);
        if (needed <= 0) continue;

        const key = p.supplier_id ? String(p.supplier_id) : 'unassigned';
        if (!grouped.has(key)) {
          grouped.set(key, {
            supplier_id: p.supplier_id,
            supplier_name: p.supplier_name,
            lead_time_days: p.lead_time_days,
            items: [],
          });
        }
        grouped.get(key).items.push({ product_id: p.id, qty_ordered: needed, unit_cost: p.unit_cost });
      }

      const created = [];
      for (const grp of grouped.values()) {
        created.push(
          createPurchaseOrder(
            {
              supplier_id: grp.supplier_id,
              supplier_name: grp.supplier_name,
              expected_date: daysFromNow(grp.lead_time_days),
              status: 'draft',
              notes: 'Auto-generated from low-stock reorder thresholds',
              items: grp.items,
            },
            actor
          )
        );
      }
      return created;
    });
  }

  function updatePurchaseOrderStatus(id, status) {
    if (!['draft', 'ordered', 'cancelled'].includes(status)) {
      throw new HttpError(400, 'Invalid PO status transition.');
    }
    const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(id);
    if (!po) throw new HttpError(404, 'Purchase order not found.');
    if (po.status === 'received') throw new HttpError(409, 'Received PO cannot change status.');
    db.prepare(`UPDATE purchase_orders SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, id);
    return getPurchaseOrder(id);
  }

  function receivePurchaseOrder(id, payload = {}, actor = 'System') {
    return runInTransaction(() => {
      const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(id);
      if (!po) throw new HttpError(404, 'Purchase order not found.');
      if (po.status === 'cancelled') throw new HttpError(409, 'Cannot receive a cancelled PO.');
      if (po.status === 'received') throw new HttpError(409, 'PO is already fully received.');

      const poItems = db.prepare('SELECT * FROM purchase_order_items WHERE po_id = ?').all(id);
      const reqLines = Array.isArray(payload.items) && payload.items.length > 0
        ? new Map(payload.items.map((l) => [Number(l.item_id), Math.trunc(Number(l.qty))]))
        : null;

      const targetWhId = payload.warehouse_id ? Number(payload.warehouse_id) : (po.warehouse_id || getDefaultWarehouseId());
      let receivedAny = false;

      for (const line of poItems) {
        const remaining = line.qty_ordered - line.qty_received;
        if (remaining <= 0) continue;

        const receiveQty = reqLines ? (reqLines.get(line.id) || 0) : remaining;
        if (receiveQty <= 0) continue;
        if (receiveQty > remaining) {
          throw new HttpError(400, `Cannot receive ${receiveQty} for ${line.sku}; only ${remaining} remaining.`);
        }

        receivedAny = true;
        db.prepare('UPDATE purchase_order_items SET qty_received = qty_received + ? WHERE id = ?').run(receiveQty, line.id);

        if (line.product_id) {
          const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(line.product_id);
          if (prod) {
            const nextQty = prod.stock_qty + receiveQty;
            db.prepare(`UPDATE products SET stock_qty = ?, updated_at = datetime('now') WHERE id = ?`).run(nextQty, prod.id);
            adjustWarehouseQty(prod.id, targetWhId, receiveQty);
            db.prepare(
              `INSERT INTO stock_movements (product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note)
               VALUES (?, ?, ?, ?, 'po_receive', ?, ?, ?, ?, ?)`
            ).run(prod.id, targetWhId, prod.sku, prod.name, receiveQty, nextQty, po.po_number, actor, `Received from ${po.supplier_name}`);
          }
        }
      }

      if (!receivedAny) throw new HttpError(400, 'Specify at least 1 unit to receive.');

      const updatedLines = db.prepare('SELECT qty_ordered, qty_received FROM purchase_order_items WHERE po_id = ?').all(id);
      const allDone = updatedLines.every((l) => l.qty_received >= l.qty_ordered);
      const nextStatus = allDone ? 'received' : 'partial';

      db.prepare(`UPDATE purchase_orders SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(nextStatus, id);
      return getPurchaseOrder(id);
    });
  }

  // ---- Sales (with line discounts, split payments, warehouse deduction) & Partial Refunds ----
  function createSale(payload, actor = 'System') {
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length === 0) throw new HttpError(400, 'Order must contain at least one line item.');

    const taxRate = Number.isFinite(Number(payload.tax_rate)) ? Math.max(0, Number(payload.tax_rate)) : 8;
    const orderDiscountInput = Number.isFinite(Number(payload.discount)) ? Math.max(0, Number(payload.discount)) : 0;
    const notes = String(payload.notes || '').trim();
    const customerId = payload.customer_id ? Number(payload.customer_id) : null;
    const warehouseId = payload.warehouse_id ? Number(payload.warehouse_id) : getDefaultWarehouseId();

    const alertCandidates = [];

    const sale = runInTransaction(() => {
      let customerName = String(payload.customer_name || 'Walk-in Customer').trim() || 'Walk-in Customer';
      if (customerId) {
        const cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
        if (!cust) throw new HttpError(404, 'Selected customer not found.');
        customerName = cust.name;
      }

      // Aggregate quantities & line discounts per product
      const byProduct = new Map();
      for (const raw of items) {
        const productId = Number(raw.product_id);
        const qty = Math.trunc(Number(raw.qty));
        const lineDisc = Number.isFinite(Number(raw.discount)) ? Math.max(0, Number(raw.discount)) : 0;
        if (!Number.isInteger(productId) || !Number.isInteger(qty) || qty <= 0) {
          throw new HttpError(400, 'Each item requires a valid product_id and positive integer qty.');
        }
        const prev = byProduct.get(productId) || { qty: 0, lineDisc: 0 };
        byProduct.set(productId, { qty: prev.qty + qty, lineDisc: round2(prev.lineDisc + lineDisc) });
      }

      const resolvedItems = [];
      let subtotal = 0;
      let costTotal = 0;

      for (const [productId, entry] of byProduct.entries()) {
        const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
        if (!product) throw new HttpError(404, `Product ID ${productId} not found.`);
        if (product.stock_qty < entry.qty) {
          throw new HttpError(
            400,
            `Insufficient stock for "${product.name}" (${product.sku}). Available: ${product.stock_qty}, requested: ${entry.qty}.`
          );
        }

        const grossLine = round2(product.unit_price * entry.qty);
        const appliedLineDisc = Math.min(grossLine, entry.lineDisc);
        const lineTotal = round2(grossLine - appliedLineDisc);
        subtotal = round2(subtotal + lineTotal);
        costTotal = round2(costTotal + product.unit_cost * entry.qty);
        resolvedItems.push({ product, qty: entry.qty, lineDisc: appliedLineDisc, lineTotal });
      }

      const orderDiscount = Math.min(subtotal, round2(orderDiscountInput));
      const taxable = Math.max(0, round2(subtotal - orderDiscount));
      const tax = round2((taxable * taxRate) / 100);
      const total = round2(taxable + tax);
      const profit = round2(taxable - costTotal);

      // Payment splits validation
      let paymentSplits = Array.isArray(payload.payment_splits) ? payload.payment_splits : [];
      let paymentMethod = String(payload.payment_method || 'Card').trim();
      if (paymentSplits.length > 0) {
        paymentSplits = paymentSplits
          .map((s) => ({ method: String(s.method || 'Card').trim(), amount: round2(Number(s.amount)) }))
          .filter((s) => s.amount > 0);
        const splitSum = round2(paymentSplits.reduce((acc, s) => acc + s.amount, 0));
        if (Math.abs(splitSum - total) > 0.05) {
          throw new HttpError(400, `Split payments ($${splitSum.toFixed(2)}) must match order total ($${total.toFixed(2)}).`);
        }
        paymentMethod = paymentSplits.length > 1 ? 'Split' : paymentSplits[0].method;
      } else {
        paymentSplits = [{ method: paymentMethod, amount: total }];
      }

      const nextNumRow = db.prepare('SELECT COALESCE(MAX(id), 0) + 1001 AS next_num FROM sales').get();
      const invoiceNo = `INV-${new Date().getFullYear()}-${nextNumRow.next_num}`;

      const saleRes = db
        .prepare(
          `INSERT INTO sales (invoice_no, customer_id, customer_name, warehouse_id, payment_method, payment_splits, subtotal, discount, tax, total, profit, status, performed_by, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`
        )
        .run(
          invoiceNo,
          customerId,
          customerName,
          warehouseId,
          paymentMethod,
          JSON.stringify(paymentSplits),
          subtotal,
          orderDiscount,
          tax,
          total,
          profit,
          actor,
          notes
        );

      const saleId = Number(saleRes.lastInsertRowid);
      const insertItem = db.prepare(
        `INSERT INTO sale_items (sale_id, product_id, sku, product_name, qty, qty_refunded, unit_price, unit_cost, discount_amount, line_total)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      );
      const decStock = db.prepare(`UPDATE products SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ?`);
      const insertMove = db.prepare(
        `INSERT INTO stock_movements (product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note)
         VALUES (?, ?, ?, ?, 'sale', ?, ?, ?, ?, ?)`
      );

      for (const entry of resolvedItems) {
        const { product, qty, lineDisc, lineTotal } = entry;
        insertItem.run(saleId, product.id, product.sku, product.name, qty, product.unit_price, product.unit_cost, lineDisc, lineTotal);
        decStock.run(qty, product.id);

        // Deduct from selected warehouse first, spilling over if multi-warehouse fulfilled
        const whStock = db.prepare('SELECT qty FROM product_stocks WHERE product_id = ? AND warehouse_id = ?').get(product.id, warehouseId);
        if ((whStock?.qty || 0) >= qty) {
          adjustWarehouseQty(product.id, warehouseId, -qty);
        } else {
          let rem = qty;
          if ((whStock?.qty || 0) > 0) {
            adjustWarehouseQty(product.id, warehouseId, -whStock.qty);
            rem -= whStock.qty;
          }
          const otherWh = db
            .prepare('SELECT warehouse_id, qty FROM product_stocks WHERE product_id = ? AND warehouse_id != ? AND qty > 0 ORDER BY qty DESC')
            .all(product.id, warehouseId);
          for (const ow of otherWh) {
            if (rem <= 0) break;
            const take = Math.min(rem, ow.qty);
            adjustWarehouseQty(product.id, ow.warehouse_id, -take);
            rem -= take;
          }
        }

        const balanceAfter = product.stock_qty - qty;
        insertMove.run(product.id, warehouseId, product.sku, product.name, -qty, balanceAfter, invoiceNo, actor, `Sold to ${customerName}`);
        alertCandidates.push({ id: product.id, prevQty: product.stock_qty });
      }

      if (customerId) {
        db.prepare(`UPDATE customers SET total_spent = round(total_spent + ?, 2), orders_count = orders_count + 1 WHERE id = ?`).run(
          total,
          customerId
        );
      }

      return getSale(saleId);
    });

    for (const c of alertCandidates) {
      const updated = getProductById(c.id);
      if (updated) emitLowStockAlertIfNeeded(updated, c.prevQty);
    }

    return sale;
  }

  function refundSale(id, payload = {}, actor = 'System') {
    return runInTransaction(() => {
      const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(id);
      if (!sale) throw new HttpError(404, 'Sale not found.');
      if (sale.status === 'refunded') throw new HttpError(409, 'This invoice has already been fully refunded.');

      const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(id);
      const reqItems = Array.isArray(payload.items) && payload.items.length > 0 ? payload.items : null;
      const reason = String(payload.reason || '').trim();

      const linesToRefund = [];
      if (reqItems) {
        const itemMap = new Map(items.map((it) => [it.id, it]));
        for (const req of reqItems) {
          const item = itemMap.get(Number(req.sale_item_id));
          if (!item) throw new HttpError(404, `Sale item ${req.sale_item_id} not found.`);
          const qty = Math.trunc(Number(req.qty));
          const availableToReturn = item.qty - item.qty_refunded;
          if (!Number.isInteger(qty) || qty <= 0) throw new HttpError(400, 'Return quantity must be positive.');
          if (qty > availableToReturn) {
            throw new HttpError(400, `Cannot refund ${qty} units of ${item.sku}; only ${availableToReturn} returnable.`);
          }
          const disposition = req.disposition === 'damaged' ? 'damaged' : 'restock';
          linesToRefund.push({ item, qty, disposition });
        }
      } else {
        for (const item of items) {
          const remaining = item.qty - item.qty_refunded;
          if (remaining > 0) {
            linesToRefund.push({ item, qty: remaining, disposition: 'restock' });
          }
        }
      }

      if (linesToRefund.length === 0) {
        throw new HttpError(400, 'No returnable items specified.');
      }

      const incStock = db.prepare(`UPDATE products SET stock_qty = stock_qty + ?, updated_at = datetime('now') WHERE id = ?`);
      const insertMove = db.prepare(
        `INSERT INTO stock_movements (product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const targetWhId = sale.warehouse_id || getDefaultWarehouseId();

      let refundedNetAmount = 0;
      const taxFactor = sale.subtotal > 0 ? (sale.total / Math.max(0.01, sale.subtotal - sale.discount)) : 1;

      for (const entry of linesToRefund) {
        const { item, qty, disposition } = entry;
        db.prepare('UPDATE sale_items SET qty_refunded = qty_refunded + ? WHERE id = ?').run(qty, item.id);

        const perUnitNet = item.line_total / item.qty;
        const orderDiscountShare = sale.subtotal > 0 ? (perUnitNet / sale.subtotal) * sale.discount : 0;
        refundedNetAmount = round2(refundedNetAmount + (perUnitNet - orderDiscountShare) * qty * taxFactor);

        if (item.product_id) {
          const prod = db.prepare('SELECT stock_qty FROM products WHERE id = ?').get(item.product_id);
          if (prod) {
            if (disposition === 'restock') {
              incStock.run(qty, item.product_id);
              adjustWarehouseQty(item.product_id, targetWhId, qty);
              insertMove.run(
                item.product_id,
                targetWhId,
                item.sku,
                item.product_name,
                'refund',
                qty,
                prod.stock_qty + qty,
                sale.invoice_no,
                actor,
                reason || `Returned to shelf (${sale.invoice_no})`
              );
            } else {
              insertMove.run(
                item.product_id,
                targetWhId,
                item.sku,
                item.product_name,
                'damaged_return',
                0,
                prod.stock_qty,
                sale.invoice_no,
                actor,
                reason || `Damaged return - not restocked (${sale.invoice_no})`
              );
            }
          }
        }
      }

      const refreshedItems = db.prepare('SELECT qty, qty_refunded FROM sale_items WHERE sale_id = ?').all(id);
      const fullyRefunded = refreshedItems.every((i) => i.qty_refunded >= i.qty);
      const nextStatus = fullyRefunded ? 'refunded' : 'partial_refund';

      if (sale.customer_id) {
        const spendDelta = fullyRefunded ? sale.total : Math.min(sale.total, refundedNetAmount);
        db.prepare(
          `UPDATE customers
           SET total_spent = MAX(0, round(total_spent - ?, 2)),
               orders_count = MAX(0, orders_count - ?)
           WHERE id = ?`
        ).run(spendDelta, fullyRefunded && sale.status !== 'refunded' ? 1 : 0, sale.customer_id);
      }

      db.prepare(`UPDATE sales SET status = ? WHERE id = ?`).run(nextStatus, id);
      return getSale(id);
    });
  }

  function listSales({ search = '', status = 'all' } = {}) {
    const rows = db
      .prepare(
        `SELECT s.*, (SELECT COALESCE(SUM(qty), 0) FROM sale_items WHERE sale_id = s.id) AS items_count
         FROM sales s
         ORDER BY s.id DESC`
      )
      .all();

    const q = search.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (status !== 'all' && row.status !== status) return false;
        if (q) {
          const hay = `${row.invoice_no} ${row.customer_name} ${row.payment_method} ${row.performed_by}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((r) => ({ ...r, payment_splits: safeParseJson(r.payment_splits, []) }));
  }

  function getSale(id) {
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(id);
    if (!sale) throw new HttpError(404, 'Sale not found.');
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(id);
    return { ...sale, payment_splits: safeParseJson(sale.payment_splits, []), items };
  }

  // ---- Customers, Suppliers, Movements, Users, Settings ----
  function listCustomers() {
    return db.prepare('SELECT * FROM customers ORDER BY total_spent DESC, id DESC').all();
  }

  function createCustomer(payload) {
    const name = String(payload.name || '').trim();
    const email = String(payload.email || '').trim();
    const phone = String(payload.phone || '').trim();
    const company = String(payload.company || '').trim();
    if (!name) throw new HttpError(400, 'Customer name is required.');
    const res = db
      .prepare(`INSERT INTO customers (name, email, phone, company) VALUES (?, ?, ?, ?)`)
      .run(name, email, phone, company);
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(res.lastInsertRowid));
  }

  function listSuppliers() {
    return db
      .prepare(
        `SELECT s.*, COUNT(p.id) AS products_count
         FROM suppliers s
         LEFT JOIN products p ON p.supplier_id = s.id
         GROUP BY s.id
         ORDER BY s.id DESC`
      )
      .all();
  }

  function createSupplier(payload) {
    const name = String(payload.name || '').trim();
    const contactName = String(payload.contact_name || '').trim();
    const email = String(payload.email || '').trim();
    const phone = String(payload.phone || '').trim();
    const leadTimeDays = Math.max(1, Math.trunc(Number(payload.lead_time_days || 5)));
    if (!name) throw new HttpError(400, 'Supplier name is required.');
    const res = db
      .prepare(`INSERT INTO suppliers (name, contact_name, email, phone, lead_time_days) VALUES (?, ?, ?, ?, ?)`)
      .run(name, contactName, email, phone, leadTimeDays);
    return db.prepare('SELECT *, 0 AS products_count FROM suppliers WHERE id = ?').get(Number(res.lastInsertRowid));
  }

  function listMovements(limit = 100) {
    return db
      .prepare(
        `SELECT m.*, COALESCE(w.code, 'MAIN') AS warehouse_code
         FROM stock_movements m
         LEFT JOIN warehouses w ON w.id = m.warehouse_id
         ORDER BY m.id DESC
         LIMIT ?`
      )
      .all(Math.min(500, Math.max(1, Number(limit) || 100)));
  }

  function listUsers() {
    return db.prepare('SELECT id, username, display_name, role, active FROM users WHERE active = 1 ORDER BY id ASC').all();
  }

  function getUserById(id) {
    return db.prepare('SELECT id, username, display_name, role, active FROM users WHERE id = ? AND active = 1').get(id);
  }

  function authenticatePin({ user_id, pin }) {
    const user = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(Number(user_id));
    if (!user) throw new HttpError(404, 'Staff user not found.');
    if (String(pin || '') !== user.pin) {
      throw new HttpError(401, 'Invalid staff PIN.');
    }
    return { id: user.id, username: user.username, display_name: user.display_name, role: user.role };
  }

  function getSettings() {
    return getSettingsMap();
  }

  function updateSettings(payload) {
    const allowed = ['company_name', 'currency', 'locale', 'default_tax_rate', 'tax_presets', 'low_stock_webhook_url'];
    const stmt = db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
    for (const k of allowed) {
      if (payload[k] !== undefined) {
        stmt.run(k, String(payload[k]).trim());
      }
    }
    return getSettingsMap();
  }

  function listAlertLogs() {
    return db.prepare('SELECT * FROM alert_logs ORDER BY id DESC LIMIT 50').all();
  }

  function testWebhook(actor = 'System') {
    const settings = getSettingsMap();
    const webhookUrl = (settings.low_stock_webhook_url || '').trim();
    const msg = `TEST_ALERT triggered by ${actor} for ${settings.company_name || 'StockPulse'}`;
    const res = db
      .prepare(
        `INSERT INTO alert_logs (event_type, sku, message, webhook_url, delivery_status)
         VALUES ('TEST_WEBHOOK', 'SYSTEM', ?, ?, ?)`
      )
      .run(msg, webhookUrl, webhookUrl ? 'pending' : 'logged (no URL configured)');

    const id = Number(res.lastInsertRowid);
    if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
      dispatchWebhookAsync(id, webhookUrl, { event: 'TEST_WEBHOOK', message: msg, timestamp: new Date().toISOString() });
    }
    return db.prepare('SELECT * FROM alert_logs WHERE id = ?').get(id);
  }

  function getDashboard() {
    const salesAgg = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status IN ('completed', 'partial_refund') THEN total ELSE 0 END), 0) AS total_revenue,
           COALESCE(SUM(CASE WHEN status IN ('completed', 'partial_refund') THEN profit ELSE 0 END), 0) AS total_profit,
           COUNT(CASE WHEN status IN ('completed', 'partial_refund') THEN 1 END) AS completed_orders,
           COUNT(CASE WHEN status = 'refunded' THEN 1 END) AS refunded_orders,
           COALESCE(SUM(CASE WHEN status IN ('completed', 'partial_refund') AND date(created_at) = date('now') THEN total ELSE 0 END), 0) AS today_revenue
         FROM sales`
      )
      .get();

    const invAgg = db
      .prepare(
        `SELECT
           COUNT(*) AS total_skus,
           COALESCE(SUM(stock_qty), 0) AS total_units,
           COALESCE(SUM(stock_qty * unit_cost), 0) AS cost_valuation,
           COALESCE(SUM(stock_qty * unit_price), 0) AS retail_valuation,
           COUNT(CASE WHEN stock_qty = 0 THEN 1 END) AS out_of_stock_count,
           COUNT(CASE WHEN stock_qty > 0 AND stock_qty <= reorder_level THEN 1 END) AS low_stock_count
         FROM products`
      )
      .get();

    const rawDaily = db
      .prepare(
        `SELECT date(created_at) AS day,
                COALESCE(SUM(CASE WHEN status IN ('completed', 'partial_refund') THEN total ELSE 0 END), 0) AS revenue,
                COALESCE(SUM(CASE WHEN status IN ('completed', 'partial_refund') THEN profit ELSE 0 END), 0) AS profit,
                COUNT(CASE WHEN status IN ('completed', 'partial_refund') THEN 1 END) AS orders
         FROM sales
         WHERE date(created_at) >= date('now', '-13 days')
         GROUP BY date(created_at)`
      )
      .all();

    const dailyMap = new Map(rawDaily.map((r) => [r.day, r]));
    const revenueSeries = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const hit = dailyMap.get(d);
      revenueSeries.push({
        date: d,
        label: d.slice(5),
        revenue: round2(hit?.revenue ?? 0),
        profit: round2(hit?.profit ?? 0),
        orders: hit?.orders ?? 0,
      });
    }

    const categories = db
      .prepare(
        `SELECT p.category,
                COUNT(DISTINCT p.id) AS skus,
                COALESCE(SUM(p.stock_qty), 0) AS units,
                COALESCE(SUM(p.stock_qty * p.unit_price), 0) AS retail_value
         FROM products p
         GROUP BY p.category
         ORDER BY retail_value DESC`
      )
      .all();

    const topProducts = db
      .prepare(
        `SELECT si.product_id, si.sku, si.product_name,
                SUM(si.qty - si.qty_refunded) AS units_sold,
                round(SUM(si.line_total), 2) AS revenue
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         WHERE s.status IN ('completed', 'partial_refund')
         GROUP BY si.sku, si.product_name
         ORDER BY revenue DESC
         LIMIT 5`
      )
      .all();

    const lowStockAlerts = db
      .prepare(
        `SELECT p.*, COALESCE(s.name, 'Unassigned') AS supplier_name
         FROM products p
         LEFT JOIN suppliers s ON p.supplier_id = s.id
         WHERE p.stock_qty <= p.reorder_level
         ORDER BY p.stock_qty ASC, (p.reorder_level - p.stock_qty) DESC`
      )
      .all();

    const recentMovements = listMovements(8);
    const openPoCount = db
      .prepare(`SELECT COUNT(*) AS count FROM purchase_orders WHERE status IN ('draft', 'ordered', 'partial')`)
      .get().count;

    const marginPct = salesAgg.total_revenue > 0 ? round2((salesAgg.total_profit / salesAgg.total_revenue) * 100) : 0;

    return {
      kpis: {
        totalRevenue: round2(salesAgg.total_revenue),
        totalProfit: round2(salesAgg.total_profit),
        marginPct,
        todayRevenue: round2(salesAgg.today_revenue),
        completedOrders: salesAgg.completed_orders,
        refundedOrders: salesAgg.refunded_orders,
        totalSkus: invAgg.total_skus,
        totalUnits: invAgg.total_units,
        costValuation: round2(invAgg.cost_valuation),
        retailValuation: round2(invAgg.retail_valuation),
        outOfStockCount: invAgg.out_of_stock_count,
        lowStockCount: invAgg.low_stock_count,
        openPoCount,
      },
      revenueSeries,
      categories,
      topProducts,
      lowStockAlerts,
      recentMovements,
    };
  }

  function exportCsv(type) {
    if (type === 'products') {
      const rows = listProducts();
      return toCsv(
        ['ID', 'SKU', 'Barcode', 'Name', 'Category', 'Supplier', 'Unit Cost', 'Unit Price', 'Stock Qty', 'Reorder Level', 'Location'],
        rows.map((r) => [r.id, r.sku, r.barcode, r.name, r.category, r.supplier_name, r.unit_cost, r.unit_price, r.stock_qty, r.reorder_level, r.location])
      );
    }
    if (type === 'sales') {
      const rows = listSales();
      return toCsv(
        ['ID', 'Invoice No', 'Customer', 'Payment Method', 'Subtotal', 'Discount', 'Tax', 'Total', 'Profit', 'Status', 'Performed By', 'Created At'],
        rows.map((r) => [r.id, r.invoice_no, r.customer_name, r.payment_method, r.subtotal, r.discount, r.tax, r.total, r.profit, r.status, r.performed_by, r.created_at])
      );
    }
    if (type === 'movements') {
      const rows = listMovements(500);
      return toCsv(
        ['ID', 'Warehouse', 'SKU', 'Product', 'Type', 'Qty Delta', 'Balance After', 'Reference', 'Performed By', 'Note', 'Created At'],
        rows.map((r) => [r.id, r.warehouse_code, r.sku, r.product_name, r.type, r.qty_delta, r.balance_after, r.reference, r.performed_by, r.note, r.created_at])
      );
    }
    throw new HttpError(400, 'Invalid export type. Use products, sales, or movements.');
  }

  function close() {
    db.close();
  }

  return {
    getDashboard,
    listProducts,
    createProduct,
    updateProduct,
    adjustStock,
    deleteProduct,
    listWarehouses,
    createWarehouse,
    listTransfers,
    createTransfer,
    listProductLots,
    createProductLot,
    listPurchaseOrders,
    getPurchaseOrder,
    createPurchaseOrder,
    autoDraftLowStockPOs,
    updatePurchaseOrderStatus,
    receivePurchaseOrder,
    listSales,
    getSale,
    createSale,
    refundSale,
    listCustomers,
    createCustomer,
    listSuppliers,
    createSupplier,
    listMovements,
    listUsers,
    getUserById,
    authenticatePin,
    getSettings,
    updateSettings,
    listAlertLogs,
    testWebhook,
    exportCsv,
    close,
  };
}

function safeParseJson(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
