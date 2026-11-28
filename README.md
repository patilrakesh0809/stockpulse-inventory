# StockPulse — Digital Inventory & Sales Management System

A full-stack inventory, multi-warehouse operations, purchase order, and POS sales management web app built with **React**, **TypeScript**, **Tailwind CSS v4**, and **Node.js** (`node:http` + built-in `node:sqlite`).

## Features

- **Overview Dashboard**: Real-time KPIs (Revenue, Gross Profit & Margin %, Retail/Cost Valuation, Low-Stock & Open PO counts), interactive 14-day Revenue & Profit SVG chart with accessible table view, top-selling SKUs, reorder attention queue, category breakdown, and recent activity feed.
- **Inventory & Lot/Serial Tracking**: Searchable catalog with warehouse stock pills, Add/Edit/Delete SKU modals, stock adjustments & restocks, lot/batch/serial & warranty expiry tracking, CSV export, and printable SVG barcode label sheets.
- **POS Checkout**: Barcode/SKU Enter-to-add, camera barcode scanner (`BarcodeDetector` API with manual/quick-scan fallback), multi-warehouse fulfillment selection, per-line and order discounts, configurable tax presets, split-payment tenders, and printable sales invoices.
- **Sales, Invoices & Partial Returns**: Searchable invoice history, full refunds, and per-line **Partial Return** workflows supporting `Restock to Shelf` vs `Damaged (Scrap)` disposition.
- **Purchase Orders (POs)**: Manual PO creation, one-click **Auto-Draft Low Stock POs** grouped by supplier lead time, status progression (`draft → ordered → partial → received`), and partial/full warehouse receiving.
- **Multi-Warehouse & Transfers**: Track stock balances per warehouse (`WH-MAIN`, `WH-WEST`, `WH-RETAIL`), add new warehouses, and execute atomic inter-warehouse transfers.
- **RBAC & Audit Trail**: PIN-authenticated staff switching (`Admin`, `Manager`, `Cashier`) with server-side permission checks and `performed_by` attribution across sales, POs, transfers, and `stock_movements`.
- **Localization & Low-Stock Webhooks**: Configurable currency/locale formatting (`USD`, `EUR`, `GBP`, `INR`, `CAD`, `JPY`), default tax rate/presets, and low-stock webhook alerts + delivery logs.

## Requirements

- **Node.js 24+** (uses built-in `node:sqlite` — no native compilation required)

## Quick Start

```bash
npm install
npm run build
npm start
```

Open **http://127.0.0.1:3000** in your browser. On first launch, `data/stockpulse.db` is created and auto-seeded with sample products, warehouses, suppliers, customers, orders, and a sample purchase order.

### Development Mode (Hot Reload)

Run the API server and Vite dev server in two terminals:

```bash
# Terminal 1 (API on :3000)
npm start

# Terminal 2 (Vite UI on :5173 with /api proxy)
npm run dev
```

## Demo Staff PINs (RBAC)

| Staff Member | Role | PIN | Permissions |
| --- | --- | --- | --- |
| Maya Lin | `admin` | `1111` | Full access, delete SKUs, add warehouses, settings & webhooks |
| Liam Vance | `manager` | `2222` | Inventory edits, stock transfers, POs & receiving, refunds |
| Noah Patel | `cashier` | `3333` | POS checkout, split payments, customer creation |

## Running Tests

```bash
npm test
```

Runs `tests/store.test.mjs` (SQLite store unit & v1→v2 schema migration tests) and `tests/api.test.mjs` (end-to-end HTTP API & RBAC integration tests).

## Project Structure

```text
stockpulse-inventory/
├── server/
│   ├── db.mjs        # Transactional SQLite store
│   ├── errors.mjs    # HttpError, rounding, date, CSV helpers
│   ├── schema.mjs    # SQLite schema & additive/constraint migrations
│   ├── seed.mjs      # Initial seed data
│   └── server.mjs    # HTTP server, RBAC middleware & static SPA serving
├── src/
│   ├── components/   # Dashboard, Inventory, POS, Sales, POs, Warehouses, Settings, BarcodeTools
│   ├── utils/        # Currency/locale formatting helpers
│   ├── api.ts        # Typed API client
│   ├── types.ts      # TypeScript interfaces
│   └── App.tsx       # Application shell & navigation
├── tests/
│   ├── api.test.mjs
│   └── store.test.mjs
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```
