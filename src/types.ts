export type ViewTab =
  | 'dashboard'
  | 'inventory'
  | 'pos'
  | 'sales'
  | 'purchase-orders'
  | 'warehouses'
  | 'operations'
  | 'settings';

export type StaffRole = 'admin' | 'manager' | 'cashier';

export interface StaffUser {
  id: number;
  username: string;
  display_name: string;
  role: StaffRole;
  active?: number;
}

export interface SystemSettings {
  company_name: string;
  currency: string;
  locale: string;
  default_tax_rate: string;
  tax_presets: string;
  low_stock_webhook_url: string;
}

export interface AlertLog {
  id: number;
  event_type: string;
  sku: string;
  message: string;
  webhook_url: string;
  delivery_status: string;
  created_at: string;
}

export interface WarehouseStock {
  product_id: number;
  warehouse_id: number;
  warehouse_code: string;
  warehouse_name: string;
  qty: number;
  bin_location: string;
}

export interface Product {
  id: number;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  supplier_id: number | null;
  supplier_name: string;
  unit_cost: number;
  unit_price: number;
  stock_qty: number;
  reorder_level: number;
  location: string;
  track_serials: number;
  updated_at: string;
  warehouse_stocks?: WarehouseStock[];
  lots_count?: number;
}

export interface ProductLot {
  id: number;
  product_id: number;
  warehouse_id: number | null;
  warehouse_name: string;
  lot_number: string;
  serial_number: string;
  qty: number;
  warranty_expiry: string;
  created_at: string;
}

export interface Warehouse {
  id: number;
  code: string;
  name: string;
  address: string;
  is_default: number;
  total_units: number;
  stocked_skus: number;
}

export interface WarehouseTransfer {
  id: number;
  transfer_no: string;
  product_id: number;
  sku: string;
  product_name: string;
  from_warehouse_id: number;
  to_warehouse_id: number;
  from_warehouse_name: string;
  from_warehouse_code: string;
  to_warehouse_name: string;
  to_warehouse_code: string;
  qty: number;
  performed_by: string;
  note: string;
  created_at: string;
}

export interface PurchaseOrder {
  id: number;
  po_number: string;
  supplier_id: number | null;
  supplier_name: string;
  warehouse_id: number | null;
  warehouse_name: string;
  status: 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled';
  expected_date: string;
  total_cost: number;
  performed_by: string;
  notes: string;
  created_at: string;
  total_ordered?: number;
  total_received?: number;
}

export interface PurchaseOrderItem {
  id: number;
  po_id: number;
  product_id: number | null;
  sku: string;
  product_name: string;
  qty_ordered: number;
  qty_received: number;
  unit_cost: number;
}

export interface PurchaseOrderDetail extends PurchaseOrder {
  items: PurchaseOrderItem[];
}

export interface Customer {
  id: number;
  name: string;
  email: string;
  phone: string;
  company: string;
  total_spent: number;
  orders_count: number;
  created_at: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  lead_time_days: number;
  products_count: number;
  created_at: string;
}

export interface PaymentSplit {
  method: string;
  amount: number;
}

export interface SaleSummary {
  id: number;
  invoice_no: string;
  customer_id: number | null;
  customer_name: string;
  warehouse_id: number | null;
  payment_method: string;
  payment_splits: PaymentSplit[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  profit: number;
  status: 'completed' | 'partial_refund' | 'refunded';
  performed_by: string;
  notes: string;
  created_at: string;
  items_count?: number;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number | null;
  sku: string;
  product_name: string;
  qty: number;
  qty_refunded: number;
  unit_price: number;
  unit_cost: number;
  discount_amount: number;
  line_total: number;
}

export interface SaleDetail extends SaleSummary {
  items: SaleItem[];
}

export interface StockMovement {
  id: number;
  product_id: number | null;
  warehouse_id: number | null;
  warehouse_code?: string;
  sku: string;
  product_name: string;
  type:
    | 'sale'
    | 'restock'
    | 'adjustment'
    | 'refund'
    | 'damaged_return'
    | 'transfer_out'
    | 'transfer_in'
    | 'po_receive'
    | 'initial';
  qty_delta: number;
  balance_after: number;
  reference: string;
  performed_by: string;
  note: string;
  created_at: string;
}

export interface DashboardData {
  kpis: {
    totalRevenue: number;
    totalProfit: number;
    marginPct: number;
    todayRevenue: number;
    completedOrders: number;
    refundedOrders: number;
    totalSkus: number;
    totalUnits: number;
    costValuation: number;
    retailValuation: number;
    outOfStockCount: number;
    lowStockCount: number;
    openPoCount: number;
  };
  revenueSeries: Array<{
    date: string;
    label: string;
    revenue: number;
    profit: number;
    orders: number;
  }>;
  categories: Array<{
    category: string;
    skus: number;
    units: number;
    retail_value: number;
  }>;
  topProducts: Array<{
    product_id: number | null;
    sku: string;
    product_name: string;
    units_sold: number;
    revenue: number;
  }>;
  lowStockAlerts: Product[];
  recentMovements: StockMovement[];
}
