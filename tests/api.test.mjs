import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../server/server.mjs';

async function startTestServer() {
  const { server } = createAppServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { server, baseUrl };
}

test('Digital Inventory & Sales HTTP API + RBAC lifecycle', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);

    // 1. RBAC PIN Auth & Role Enforcement
    const badPin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 3, pin: '0000' }),
    });
    assert.equal(badPin.status, 401);

    const cashierLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 3, pin: '3333' }),
    });
    assert.equal(cashierLogin.status, 200);
    const cashier = await cashierLogin.json();
    assert.equal(cashier.role, 'cashier');

    // Cashier blocked from settings update & SKU deletion
    const forbiddenSettings = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': String(cashier.id) },
      body: JSON.stringify({ currency: 'EUR' }),
    });
    assert.equal(forbiddenSettings.status, 403);

    // 2. Admin creates SKU, tests PO auto-draft, and tests split-payment sale + partial refund
    const createdRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': '1' },
      body: JSON.stringify({
        sku: 'CAM-4K-PRO',
        barcode: '890100100999',
        name: 'Studio 4K USB-C Webcam',
        category: 'Peripherals',
        unit_cost: 70,
        unit_price: 130,
        stock_qty: 10,
        reorder_level: 3,
        location: 'Aisle A-09',
      }),
    });
    assert.equal(createdRes.status, 201);
    const created = await createdRes.json();

    // Cashier CAN ring up a POS sale
    const saleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': String(cashier.id) },
      body: JSON.stringify({
        payment_method: 'Split',
        payment_splits: [
          { method: 'Card', amount: 200 },
          { method: 'Cash', amount: 86 },
        ],
        discount: 0,
        tax_rate: 10,
        items: [{ product_id: created.id, qty: 2, discount: 0 }],
      }),
    });
    assert.equal(saleRes.status, 201);
    const sale = await saleRes.json();
    assert.equal(sale.total, 286);
    assert.equal(sale.performed_by, 'Noah Patel (Cashier)');

    // Cashier CANNOT process refund (403); Manager CAN (200)
    const cashierRefund = await fetch(`${baseUrl}/api/sales/${sale.id}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': String(cashier.id) },
      body: JSON.stringify({}),
    });
    assert.equal(cashierRefund.status, 403);

    const mgrPartialRefund = await fetch(`${baseUrl}/api/sales/${sale.id}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': '2' },
      body: JSON.stringify({
        items: [{ sale_item_id: sale.items[0].id, qty: 1, disposition: 'restock' }],
      }),
    });
    assert.equal(mgrPartialRefund.status, 200);
    const refundedSale = await mgrPartialRefund.json();
    assert.equal(refundedSale.status, 'partial_refund');

    // Auto-draft POs endpoint
    const poRes = await fetch(`${baseUrl}/api/purchase-orders/auto-draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': '2' },
      body: '{}',
    });
    assert.equal(poRes.status, 201);
    const draftedPos = await poRes.json();
    assert.ok(Array.isArray(draftedPos) && draftedPos.length >= 1);

    const listPoRes = await fetch(`${baseUrl}/api/purchase-orders`);
    assert.equal(listPoRes.status, 200);
    const listedPos = await listPoRes.json();
    assert.ok(Array.isArray(listedPos) && listedPos.length >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
