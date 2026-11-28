import { daysAgo, daysFromNow, round2 } from './errors.mjs';

export function seedDatabase(db, runInTransaction) {
  runInTransaction(() => {
    // 1. Users (RBAC staff accounts)
    const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    if (userCount === 0) {
      const insUser = db.prepare(
        `INSERT INTO users (username, display_name, role, pin) VALUES (?, ?, ?, ?)`
      );
      insUser.run('maya.admin', 'Maya Lin (Admin)', 'admin', '1111');
      insUser.run('liam.mgr', 'Liam Vance (Manager)', 'manager', '2222');
      insUser.run('noah.pos', 'Noah Patel (Cashier)', 'cashier', '3333');
    }

    // 2. Settings
    const defaultSettings = {
      company_name: 'StockPulse Hardware & Ops',
      currency: 'USD',
      locale: 'en-US',
      default_tax_rate: '8',
      tax_presets: '0, 5, 8, 12, 18',
      low_stock_webhook_url: '',
    };
    const insSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
    for (const [k, v] of Object.entries(defaultSettings)) {
      insSetting.run(k, v);
    }

    // 3. Warehouses
    let whCount = db.prepare('SELECT COUNT(*) AS count FROM warehouses').get().count;
    if (whCount === 0) {
      const insWh = db.prepare(
        `INSERT INTO warehouses (code, name, address, is_default) VALUES (?, ?, ?, ?)`
      );
      insWh.run('WH-MAIN', 'Main Distribution Hub', '420 Industrial Pkwy, Austin TX', 1);
      insWh.run('WH-WEST', 'West Coast Fulfillment', '880 Harbor Blvd, Oakland CA', 0);
      insWh.run('WH-RETAIL', 'Showroom & Retail Counter', '150 Market St, San Francisco CA', 0);
    }

    const defaultWh = db.prepare('SELECT id FROM warehouses WHERE is_default = 1 LIMIT 1').get() ||
      db.prepare('SELECT id FROM warehouses ORDER BY id ASC LIMIT 1').get();
    const westWh = db.prepare(`SELECT id FROM warehouses WHERE code = 'WH-WEST'`).get();
    const retailWh = db.prepare(`SELECT id FROM warehouses WHERE code = 'WH-RETAIL'`).get();

    // 4. Core inventory & sales seed if products table is empty
    const prodCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
    if (prodCount === 0) {
      const insertSupplier = db.prepare(
        `INSERT INTO suppliers (name, contact_name, email, phone, lead_time_days)
         VALUES (?, ?, ?, ?, ?)`
      );
      const s1 = Number(insertSupplier.run('Apex Peripheral Co.', 'Maya Lin', 'orders@apexperipherals.io', '+1-415-555-0142', 4).lastInsertRowid);
      const s2 = Number(insertSupplier.run('NovaNet Hardware', 'Daniel Brooks', 'supply@novanet.dev', '+1-206-555-0188', 6).lastInsertRowid);
      const s3 = Number(insertSupplier.run('Lumen Display Labs', 'Priya Nair', 'b2b@lumendisplay.com', '+1-512-555-0193', 7).lastInsertRowid);
      const s4 = Number(insertSupplier.run('VoltCore Power Systems', 'Liam Vance', 'fulfillment@voltcore.io', '+1-312-555-0117', 3).lastInsertRowid);

      const insertProduct = db.prepare(
        `INSERT INTO products (sku, barcode, name, category, supplier_id, unit_cost, unit_price, stock_qty, reorder_level, location, track_serials)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertMove = db.prepare(
        `INSERT INTO stock_movements (product_id, warehouse_id, sku, product_name, type, qty_delta, balance_after, reference, performed_by, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const seedProducts = [
        ['KB-MECH-75', '890100100101', 'Keychron K2 Pro Wireless Keyboard', 'Peripherals', s1, 68.0, 119.0, 42, 12, 'Aisle A-01', 0],
        ['MS-ERG-02', '890100100102', 'Logi MX Master 3S Mouse', 'Peripherals', s1, 58.0, 99.0, 34, 10, 'Aisle A-02', 0],
        ['MN-UHD-27', '890100100103', 'UltraSharp 27" 4K USB-C Monitor', 'Displays', s3, 310.0, 469.0, 7, 8, 'Bay B-04', 1],
        ['MN-OLED-34', '890100100104', 'ProView 34" Curved Ultrawide', 'Displays', s3, 520.0, 749.0, 0, 5, 'Bay B-05', 1],
        ['DK-TB4-11', '890100100105', 'CalDigit Thunderbolt 4 Dock', 'Connectivity', s2, 195.0, 299.0, 18, 6, 'Aisle C-01', 1],
        ['RT-WIFI7-X', '890100100106', 'Tri-Band Wi-Fi 7 Mesh Router', 'Networking', s2, 145.0, 239.0, 5, 8, 'Aisle C-03', 1],
        ['SW-POE-16', '890100100107', 'Managed 16-Port Gigabit PoE Switch', 'Networking', s2, 112.0, 189.0, 22, 6, 'Aisle C-04', 1],
        ['AU-ANC-90', '890100100108', 'StudioQuiet ANC Wireless Headset', 'Audio', s1, 92.0, 169.0, 29, 10, 'Aisle D-01', 0],
        ['AU-MIC-USB', '890100100109', 'Broadcast Cardioid USB-C Mic', 'Audio', s1, 64.0, 115.0, 14, 8, 'Aisle D-02', 0],
        ['PW-GAN-140', '890100100110', 'GaN 140W 4-Port Fast Charger', 'Power', s4, 34.0, 69.0, 56, 15, 'Bin E-01', 0],
        ['PW-UPS-1500', '890100100111', 'SmartSine 1500VA Battery UPS', 'Power', s4, 138.0, 219.0, 4, 6, 'Bay E-03', 1],
        ['ST-NVME-2T', '890100100112', 'Rugged 2TB NVMe Portable SSD', 'Storage', s2, 105.0, 179.0, 31, 10, 'Vault F-01', 1],
      ];

      const productMap = new Map();
      for (const p of seedProducts) {
        const id = Number(insertProduct.run(...p).lastInsertRowid);
        productMap.set(p[0], { id, sku: p[0], name: p[2], cost: p[5], price: p[6], stock: p[7], loc: p[9], trackSerials: p[10] });
        insertMove.run(id, defaultWh.id, p[0], p[2], 'initial', p[7], p[7], 'INIT-SEED', 'Maya Lin (Admin)', 'Opening warehouse balance', daysAgo(15));
      }

      const insertCustomer = db.prepare(
        `INSERT INTO customers (name, email, phone, company, total_spent, orders_count)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      const c1 = Number(insertCustomer.run('Northstar Studios', 'procurement@northstar.studio', '+1-415-555-0201', 'Northstar Media LLC', 0, 0).lastInsertRowid);
      const c2 = Number(insertCustomer.run('Arjun Mehta', 'arjun.mehta@cloudgrid.io', '+1-650-555-0218', 'CloudGrid Systems', 0, 0).lastInsertRowid);
      const c3 = Number(insertCustomer.run('Elena Rostova', 'elena@vervecreative.co', '+1-212-555-0244', 'Verve Creative', 0, 0).lastInsertRowid);
      const c4 = Number(insertCustomer.run('Marcus Chen', 'mchen@finleaf.com', '+1-312-555-0279', 'FinLeaf Capital', 0, 0).lastInsertRowid);

      const historicalOrders = [
        { days: 12, inv: 'INV-2026-1001', cid: c1, cname: 'Northstar Studios', pay: 'Bank Transfer', items: [['KB-MECH-75', 4], ['MS-ERG-02', 4]], disc: 20 },
        { days: 10, inv: 'INV-2026-1002', cid: c2, cname: 'Arjun Mehta', pay: 'Card', items: [['MN-UHD-27', 2], ['DK-TB4-11', 2]], disc: 0 },
        { days: 8, inv: 'INV-2026-1003', cid: null, cname: 'Walk-in Customer', pay: 'Cash', items: [['PW-GAN-140', 3], ['ST-NVME-2T', 1]], disc: 0 },
        { days: 7, inv: 'INV-2026-1004', cid: c3, cname: 'Elena Rostova', pay: 'Card', items: [['AU-ANC-90', 3], ['AU-MIC-USB', 2]], disc: 15 },
        { days: 5, inv: 'INV-2026-1005', cid: c4, cname: 'Marcus Chen', pay: 'Bank Transfer', items: [['RT-WIFI7-X', 2], ['SW-POE-16', 2], ['PW-UPS-1500', 1]], disc: 35 },
        { days: 4, inv: 'INV-2026-1006', cid: c1, cname: 'Northstar Studios', pay: 'Card', items: [['MN-UHD-27', 1], ['KB-MECH-75', 2]], disc: 0 },
        { days: 2, inv: 'INV-2026-1007', cid: c2, cname: 'Arjun Mehta', pay: 'UPI/Digital', items: [['ST-NVME-2T', 4], ['PW-GAN-140', 5]], disc: 25 },
        { days: 1, inv: 'INV-2026-1008', cid: c3, cname: 'Elena Rostova', pay: 'Card', items: [['DK-TB4-11', 2], ['MS-ERG-02', 3]], disc: 0 },
        { days: 0, inv: 'INV-2026-1009', cid: c4, cname: 'Marcus Chen', pay: 'Card', items: [['AU-ANC-90', 2], ['KB-MECH-75', 3], ['PW-GAN-140', 4]], disc: 10 },
      ];

      const insertSale = db.prepare(
        `INSERT INTO sales (invoice_no, customer_id, customer_name, warehouse_id, payment_method, payment_splits, subtotal, discount, tax, total, profit, status, performed_by, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', 'Maya Lin (Admin)', '', ?)`
      );
      const insertSaleItem = db.prepare(
        `INSERT INTO sale_items (sale_id, product_id, sku, product_name, qty, qty_refunded, unit_price, unit_cost, discount_amount, line_total)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0, ?)`
      );
      const updateCustomerStats = db.prepare(
        `UPDATE customers SET total_spent = total_spent + ?, orders_count = orders_count + 1 WHERE id = ?`
      );

      for (const order of historicalOrders) {
        let subtotal = 0;
        let costTotal = 0;
        const resolved = order.items.map(([sku, qty]) => {
          const p = productMap.get(sku);
          const lineTotal = round2(p.price * qty);
          subtotal = round2(subtotal + lineTotal);
          costTotal = round2(costTotal + p.cost * qty);
          return { p, qty, lineTotal };
        });
        const taxable = Math.max(0, round2(subtotal - order.disc));
        const tax = round2(taxable * 0.08);
        const total = round2(taxable + tax);
        const profit = round2(taxable - costTotal);
        const ts = daysAgo(order.days);
        const splits = JSON.stringify([{ method: order.pay, amount: total }]);

        const saleId = Number(
          insertSale.run(order.inv, order.cid, order.cname, defaultWh.id, order.pay, splits, subtotal, order.disc, tax, total, profit, ts).lastInsertRowid
        );

        for (const item of resolved) {
          insertSaleItem.run(saleId, item.p.id, item.p.sku, item.p.name, item.qty, item.p.price, item.p.cost, item.lineTotal);
          insertMove.run(
            item.p.id,
            defaultWh.id,
            item.p.sku,
            item.p.name,
            'sale',
            -item.qty,
            item.p.stock,
            order.inv,
            'Maya Lin (Admin)',
            `Sold to ${order.cname}`,
            ts
          );
        }

        if (order.cid) {
          updateCustomerStats.run(total, order.cid);
        }
      }
    }

    // 5. Backfill product_stocks for any products lacking warehouse rows
    const products = db.prepare('SELECT * FROM products').all();
    const insPs = db.prepare(
      `INSERT OR IGNORE INTO product_stocks (product_id, warehouse_id, qty, bin_location) VALUES (?, ?, ?, ?)`
    );
    for (const prod of products) {
      const existingRows = db.prepare('SELECT COUNT(*) AS count FROM product_stocks WHERE product_id = ?').get(prod.id).count;
      if (existingRows === 0) {
        if (westWh && retailWh && prod.stock_qty >= 10) {
          const retailQty = Math.min(4, Math.floor(prod.stock_qty * 0.15));
          const westQty = Math.min(8, Math.floor(prod.stock_qty * 0.25));
          const mainQty = prod.stock_qty - retailQty - westQty;
          insPs.run(prod.id, defaultWh.id, mainQty, prod.location || 'Main');
          insPs.run(prod.id, westWh.id, westQty, 'West-Rack-1');
          insPs.run(prod.id, retailWh.id, retailQty, 'Showroom-A');
        } else {
          insPs.run(prod.id, defaultWh.id, prod.stock_qty, prod.location || 'Main');
          if (westWh) insPs.run(prod.id, westWh.id, 0, 'West-Rack-1');
          if (retailWh) insPs.run(prod.id, retailWh.id, 0, 'Showroom-A');
        }
      }
    }

    // 6. Seed sample Lot / Serial records if empty
    const lotCount = db.prepare('SELECT COUNT(*) AS count FROM product_lots').get().count;
    if (lotCount === 0) {
      const insLot = db.prepare(
        `INSERT INTO product_lots (product_id, warehouse_id, lot_number, serial_number, qty, warranty_expiry)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      const mn = db.prepare(`SELECT id FROM products WHERE sku = 'MN-UHD-27'`).get();
      const dk = db.prepare(`SELECT id FROM products WHERE sku = 'DK-TB4-11'`).get();
      const ssd = db.prepare(`SELECT id FROM products WHERE sku = 'ST-NVME-2T'`).get();
      if (mn) {
        insLot.run(mn.id, defaultWh.id, 'LOT-2026-Q4', 'SN-U27-90411', 1, daysFromNow(720));
        insLot.run(mn.id, defaultWh.id, 'LOT-2026-Q4', 'SN-U27-90412', 1, daysFromNow(720));
      }
      if (dk) {
        insLot.run(dk.id, defaultWh.id, 'LOT-TB4-881', 'SN-TB4-31005', 1, daysFromNow(365));
      }
      if (ssd) {
        insLot.run(ssd.id, defaultWh.id, 'LOT-NVME-12', '', 15, daysFromNow(1095));
      }
    }

    // 7. Seed sample Purchase Order if empty
    const poCount = db.prepare('SELECT COUNT(*) AS count FROM purchase_orders').get().count;
    if (poCount === 0) {
      const lumen = db.prepare(`SELECT id, name, lead_time_days FROM suppliers WHERE name LIKE 'Lumen%'`).get();
      const oled = db.prepare(`SELECT id, sku, name, unit_cost FROM products WHERE sku = 'MN-OLED-34'`).get();
      const uhd = db.prepare(`SELECT id, sku, name, unit_cost FROM products WHERE sku = 'MN-UHD-27'`).get();
      if (lumen && oled && uhd) {
        const total = round2(oled.unit_cost * 6 + uhd.unit_cost * 5);
        const poId = Number(
          db
            .prepare(
              `INSERT INTO purchase_orders (po_number, supplier_id, supplier_name, warehouse_id, status, expected_date, total_cost, performed_by, notes)
               VALUES (?, ?, ?, ?, 'ordered', ?, ?, 'Liam Vance (Manager)', 'Replenishment for Q4 display demand')`
            )
            .run('PO-2026-2001', lumen.id, lumen.name, defaultWh.id, daysFromNow(lumen.lead_time_days), total)
            .lastInsertRowid
        );
        const insPoi = db.prepare(
          `INSERT INTO purchase_order_items (po_id, product_id, sku, product_name, qty_ordered, qty_received, unit_cost)
           VALUES (?, ?, ?, ?, ?, 0, ?)`
        );
        insPoi.run(poId, oled.id, oled.sku, oled.name, 6, oled.unit_cost);
        insPoi.run(poId, uhd.id, uhd.sku, uhd.name, 5, uhd.unit_cost);
      }
    }
  });
}
