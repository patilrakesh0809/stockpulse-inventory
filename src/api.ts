import type {
  AlertLog,
  Customer,
  DashboardData,
  Product,
  ProductLot,
  PurchaseOrder,
  PurchaseOrderDetail,
  SaleDetail,
  SaleSummary,
  StaffUser,
  StockMovement,
  Supplier,
  SystemSettings,
  Warehouse,
  WarehouseTransfer,
} from './types';

let activeUserId = 1;

export function setApiActorUserId(userId: number) {
  activeUserId = userId;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': String(activeUserId),
      ...(options?.headers || {}),
    },
    ...options,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth & Settings
  listUsers: () => request<StaffUser[]>('/api/auth/users'),
  loginPin: (user_id: number, pin: string) =>
    request<StaffUser>('/api/auth/login', { method: 'POST', body: JSON.stringify({ user_id, pin }) }),
  getSettings: () => request<SystemSettings>('/api/settings'),
  updateSettings: (payload: Partial<SystemSettings>) =>
    request<SystemSettings>('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  listAlerts: () => request<AlertLog[]>('/api/alerts'),
  testWebhook: () => request<AlertLog>('/api/alerts/test', { method: 'POST', body: '{}' }),

  // Dashboard
  getDashboard: () => request<DashboardData>('/api/dashboard'),

  // Inventory & Lots
  listProducts: (params?: { search?: string; category?: string; stockStatus?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.category) qs.set('category', params.category);
    if (params?.stockStatus) qs.set('stockStatus', params.stockStatus);
    const q = qs.toString();
    return request<Product[]>(`/api/products${q ? `?${q}` : ''}`);
  },
  createProduct: (payload: Record<string, unknown>) =>
    request<Product>('/api/products', { method: 'POST', body: JSON.stringify(payload) }),
  updateProduct: (id: number, payload: Record<string, unknown>) =>
    request<Product>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  adjustStock: (
    id: number,
    payload: { type: 'restock' | 'adjustment'; qtyDelta: number; note?: string; warehouse_id?: number | null }
  ) => request<Product>(`/api/products/${id}/adjust-stock`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteProduct: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/products/${id}`, { method: 'DELETE' }),
  listProductLots: (id: number) => request<ProductLot[]>(`/api/products/${id}/lots`),
  createProductLot: (id: number, payload: Record<string, unknown>) =>
    request<ProductLot>(`/api/products/${id}/lots`, { method: 'POST', body: JSON.stringify(payload) }),

  // Warehouses & Transfers
  listWarehouses: () => request<Warehouse[]>('/api/warehouses'),
  createWarehouse: (payload: Record<string, unknown>) =>
    request<Warehouse>('/api/warehouses', { method: 'POST', body: JSON.stringify(payload) }),
  listTransfers: () => request<WarehouseTransfer[]>('/api/transfers'),
  createTransfer: (payload: Record<string, unknown>) =>
    request<WarehouseTransfer>('/api/transfers', { method: 'POST', body: JSON.stringify(payload) }),

  // Purchase Orders
  listPurchaseOrders: () => request<PurchaseOrder[]>('/api/purchase-orders'),
  getPurchaseOrder: (id: number) => request<PurchaseOrderDetail>(`/api/purchase-orders/${id}`),
  createPurchaseOrder: (payload: Record<string, unknown>) =>
    request<PurchaseOrderDetail>('/api/purchase-orders', { method: 'POST', body: JSON.stringify(payload) }),
  autoDraftPOs: () => request<PurchaseOrderDetail[]>('/api/purchase-orders/auto-draft', { method: 'POST', body: '{}' }),
  updatePoStatus: (id: number, status: 'draft' | 'ordered' | 'cancelled') =>
    request<PurchaseOrderDetail>(`/api/purchase-orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  receivePo: (
    id: number,
    payload: { warehouse_id?: number | null; items?: Array<{ item_id: number; qty: number }> }
  ) =>
    request<PurchaseOrderDetail>(`/api/purchase-orders/${id}/receive`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Sales & Partial Refunds
  listSales: (params?: { search?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    const q = qs.toString();
    return request<SaleSummary[]>(`/api/sales${q ? `?${q}` : ''}`);
  },
  getSale: (id: number) => request<SaleDetail>(`/api/sales/${id}`),
  createSale: (payload: {
    customer_id?: number | null;
    customer_name?: string;
    warehouse_id?: number | null;
    payment_method: string;
    payment_splits?: Array<{ method: string; amount: number }>;
    discount: number;
    tax_rate: number;
    notes?: string;
    items: Array<{ product_id: number; qty: number; discount?: number }>;
  }) => request<SaleDetail>('/api/sales', { method: 'POST', body: JSON.stringify(payload) }),
  refundSale: (
    id: number,
    payload?: {
      reason?: string;
      items?: Array<{ sale_item_id: number; qty: number; disposition: 'restock' | 'damaged' }>;
    }
  ) =>
    request<SaleDetail>(`/api/sales/${id}/refund`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  // Customers, Suppliers, Ledger
  listCustomers: () => request<Customer[]>('/api/customers'),
  createCustomer: (payload: Record<string, unknown>) =>
    request<Customer>('/api/customers', { method: 'POST', body: JSON.stringify(payload) }),
  listSuppliers: () => request<Supplier[]>('/api/suppliers'),
  createSupplier: (payload: Record<string, unknown>) =>
    request<Supplier>('/api/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
  listMovements: (limit = 150) => request<StockMovement[]>(`/api/movements?limit=${limit}`),
};
