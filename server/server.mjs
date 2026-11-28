import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, HttpError } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DEFAULT_DB_PATH = path.join(ROOT_DIR, 'data', 'stockpulse.db');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

export function createAppServer({ dbPath = DEFAULT_DB_PATH } = {}) {
  const store = createStore(dbPath);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, url, store);
        return;
      }

      serveStatic(pathname, res);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      const message = err instanceof HttpError ? err.message : 'Internal server error';
      if (!(err instanceof HttpError)) {
        console.error('[server error]', err);
      }
      sendJson(res, status, { error: message });
    }
  });

  server.on('close', () => {
    store.close();
  });

  return { server, store };
}

function resolveActor(req, store) {
  const userIdHeader = req.headers['x-user-id'];
  if (userIdHeader) {
    const user = store.getUserById(Number(userIdHeader));
    if (user) return user;
  }
  return { id: 1, display_name: 'Maya Lin (Admin)', role: 'admin' };
}

function requireRole(actor, allowedRoles, actionLabel) {
  if (!allowedRoles.includes(actor.role)) {
    throw new HttpError(403, `Role "${actor.role}" is not permitted to ${actionLabel}.`);
  }
}

async function handleApi(req, res, url, store) {
  const method = req.method || 'GET';
  const pathname = url.pathname;
  const actor = resolveActor(req, store);

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, timestamp: new Date().toISOString() });
  }

  // Auth / Staff RBAC
  if (method === 'GET' && pathname === '/api/auth/users') {
    return sendJson(res, 200, store.listUsers());
  }
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    return sendJson(res, 200, store.authenticatePin(body));
  }

  // Settings & Alert Logs
  if (method === 'GET' && pathname === '/api/settings') {
    return sendJson(res, 200, store.getSettings());
  }
  if (method === 'PATCH' && pathname === '/api/settings') {
    requireRole(actor, ['admin'], 'update system settings');
    const body = await readJsonBody(req);
    return sendJson(res, 200, store.updateSettings(body));
  }
  if (method === 'GET' && pathname === '/api/alerts') {
    return sendJson(res, 200, store.listAlertLogs());
  }
  if (method === 'POST' && pathname === '/api/alerts/test') {
    requireRole(actor, ['admin', 'manager'], 'test low-stock webhook');
    return sendJson(res, 200, store.testWebhook(actor.display_name));
  }

  if (method === 'GET' && pathname === '/api/dashboard') {
    return sendJson(res, 200, store.getDashboard());
  }

  // Products
  if (method === 'GET' && pathname === '/api/products') {
    return sendJson(
      res,
      200,
      store.listProducts({
        search: url.searchParams.get('search') || '',
        category: url.searchParams.get('category') || '',
        stockStatus: url.searchParams.get('stockStatus') || 'all',
      })
    );
  }
  if (method === 'POST' && pathname === '/api/products') {
    requireRole(actor, ['admin', 'manager'], 'create inventory products');
    const body = await readJsonBody(req);
    return sendJson(res, 201, store.createProduct(body, actor.display_name));
  }

  const productMatch = pathname.match(/^\/api\/products\/(\d+)$/);
  if (productMatch) {
    const id = Number(productMatch[1]);
    if (method === 'PATCH') {
      requireRole(actor, ['admin', 'manager'], 'edit inventory products');
      const body = await readJsonBody(req);
      return sendJson(res, 200, store.updateProduct(id, body));
    }
    if (method === 'DELETE') {
      requireRole(actor, ['admin'], 'delete inventory products');
      return sendJson(res, 200, store.deleteProduct(id));
    }
  }

  const adjustMatch = pathname.match(/^\/api\/products\/(\d+)\/adjust-stock$/);
  if (method === 'POST' && adjustMatch) {
    requireRole(actor, ['admin', 'manager'], 'adjust inventory stock');
    const id = Number(adjustMatch[1]);
    const body = await readJsonBody(req);
    return sendJson(res, 200, store.adjustStock(id, body, actor.display_name));
  }

  const lotsMatch = pathname.match(/^\/api\/products\/(\d+)\/lots$/);
  if (lotsMatch) {
    const id = Number(lotsMatch[1]);
    if (method === 'GET') return sendJson(res, 200, store.listProductLots(id));
    if (method === 'POST') {
      requireRole(actor, ['admin', 'manager'], 'register lot or serial numbers');
      const body = await readJsonBody(req);
      return sendJson(res, 201, store.createProductLot(id, body));
    }
  }

  // Warehouses & Transfers
  if (method === 'GET' && pathname === '/api/warehouses') {
    return sendJson(res, 200, store.listWarehouses());
  }
  if (method === 'POST' && pathname === '/api/warehouses') {
    requireRole(actor, ['admin'], 'create warehouses');
    const body = await readJsonBody(req);
    return sendJson(res, 201, store.createWarehouse(body));
  }
  if (method === 'GET' && pathname === '/api/transfers') {
    return sendJson(res, 200, store.listTransfers());
  }
  if (method === 'POST' && pathname === '/api/transfers') {
    requireRole(actor, ['admin', 'manager'], 'transfer stock between warehouses');
    const body = await readJsonBody(req);
    return sendJson(res, 201, store.createTransfer(body, actor.display_name));
  }

  // Purchase Orders
  if (method === 'GET' && pathname === '/api/purchase-orders') {
    return sendJson(res, 200, store.listPurchaseOrders());
  }
  if (method === 'POST' && pathname === '/api/purchase-orders') {
    requireRole(actor, ['admin', 'manager'], 'create purchase orders');
    const body = await readJsonBody(req);
    return sendJson(res, 201, store.createPurchaseOrder(body, actor.display_name));
  }
  if (method === 'POST' && pathname === '/api/purchase-orders/auto-draft') {
    requireRole(actor, ['admin', 'manager'], 'auto-draft purchase orders');
    return sendJson(res, 201, store.autoDraftLowStockPOs(actor.display_name));
  }

  const poMatch = pathname.match(/^\/api\/purchase-orders\/(\d+)$/);
  if (method === 'GET' && poMatch) {
    return sendJson(res, 200, store.getPurchaseOrder(Number(poMatch[1])));
  }
  const poStatusMatch = pathname.match(/^\/api\/purchase-orders\/(\d+)\/status$/);
  if (method === 'PATCH' && poStatusMatch) {
    requireRole(actor, ['admin', 'manager'], 'update purchase order status');
    const body = await readJsonBody(req);
    return sendJson(res, 200, store.updatePurchaseOrderStatus(Number(poStatusMatch[1]), body.status));
  }
  const poReceiveMatch = pathname.match(/^\/api\/purchase-orders\/(\d+)\/receive$/);
  if (method === 'POST' && poReceiveMatch) {
    requireRole(actor, ['admin', 'manager'], 'receive purchase orders');
    const body = await readJsonBody(req);
    return sendJson(res, 200, store.receivePurchaseOrder(Number(poReceiveMatch[1]), body, actor.display_name));
  }

  // Sales & Refunds
  if (method === 'GET' && pathname === '/api/sales') {
    return sendJson(
      res,
      200,
      store.listSales({
        search: url.searchParams.get('search') || '',
        status: url.searchParams.get('status') || 'all',
      })
    );
  }
  if (method === 'POST' && pathname === '/api/sales') {
    const body = await readJsonBody(req);
    return sendJson(res, 201, store.createSale(body, actor.display_name));
  }

  const saleMatch = pathname.match(/^\/api\/sales\/(\d+)$/);
  if (method === 'GET' && saleMatch) {
    return sendJson(res, 200, store.getSale(Number(saleMatch[1])));
  }

  const refundMatch = pathname.match(/^\/api\/sales\/(\d+)\/refund$/);
  if (method === 'POST' && refundMatch) {
    requireRole(actor, ['admin', 'manager'], 'process refunds');
    const body = await readJsonBody(req);
    return sendJson(res, 200, store.refundSale(Number(refundMatch[1]), body, actor.display_name));
  }

  // Customers & Suppliers & Movements & Export
  if (method === 'GET' && pathname === '/api/customers') {
    return sendJson(res, 200, store.listCustomers());
  }
  if (method === 'POST' && pathname === '/api/customers') {
    const body = await readJsonBody(req);
    return sendJson(res, 201, store.createCustomer(body));
  }

  if (method === 'GET' && pathname === '/api/suppliers') {
    return sendJson(res, 200, store.listSuppliers());
  }
  if (method === 'POST' && pathname === '/api/suppliers') {
    requireRole(actor, ['admin', 'manager'], 'add suppliers');
    const body = await readJsonBody(req);
    return sendJson(res, 201, store.createSupplier(body));
  }

  if (method === 'GET' && pathname === '/api/movements') {
    const limit = Number(url.searchParams.get('limit') || 100);
    return sendJson(res, 200, store.listMovements(limit));
  }

  if (method === 'GET' && pathname === '/api/export/csv') {
    const type = url.searchParams.get('type') || 'products';
    const csv = store.exportCsv(type);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="stockpulse-${type}.csv"`,
    });
    res.end(csv);
    return;
  }

  sendJson(res, 404, { error: 'API endpoint not found.' });
}

function serveStatic(pathname, res) {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('StockPulse API is running. Run "npm run build" to serve the production UI or use Vite dev server.');
    return;
  }

  const cleanPath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.resolve(DIST_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let targetFile = resolved;
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    targetFile = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(targetFile);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(targetFile).pipe(res);
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new HttpError(413, 'Request body too large.'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, 'Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const { server } = createAppServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`StockPulse server listening on http://127.0.0.1:${port}`);
  });
}
