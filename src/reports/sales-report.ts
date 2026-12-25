/**
 * Cálculo del reporte de ventas (función pura, sin base de datos, para poder probarla).
 * Todos los valores de dinero van SIN IVA salvo `total` (con IVA).
 */
import { dayKeyBogota } from '../common/dates';

export interface ReportItem {
  saleId: number;
  createdAt: Date;
  seller: string;
  productId: number;
  sku: string;
  product: string;
  category: string | null;
  quantity: number;
  /** subtotal de la línea sin IVA */
  revenue: number;
  /** costo unitario guardado en la venta */
  unitCost: number;
}

export interface ReportSale {
  id: number;
  createdAt: Date;
  seller: string;
  customer: string | null;
  subtotal: number;
  tax: number;
  total: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

function group<T extends { revenue: number; cost: number }>(
  map: Map<string, T>,
  key: string,
  init: () => T,
  apply: (row: T) => void,
) {
  const row = map.get(key) ?? init();
  apply(row);
  map.set(key, row);
}

export function buildSalesReport(sales: ReportSale[], items: ReportItem[], from: Date, to: Date) {
  const revenue = items.reduce((s, i) => s + i.revenue, 0);
  const knownCostItems = items.filter((i) => i.unitCost > 0);
  const cost = knownCostItems.reduce((s, i) => s + i.unitCost * i.quantity, 0);
  const revenueWithCost = knownCostItems.reduce((s, i) => s + i.revenue, 0);
  const profit = revenueWithCost - cost;

  // Por día si el periodo es corto; por mes si pasa de 62 días
  const byMonth = to.getTime() - from.getTime() > 62 * 86_400_000;
  const periodKey = (d: Date) => (byMonth ? dayKeyBogota(d).slice(0, 7) : dayKeyBogota(d));
  const periods = new Map<string, { period: string; sales: number; total: number }>();
  for (const s of sales) {
    const k = periodKey(s.createdAt);
    const row = periods.get(k) ?? { period: k, sales: 0, total: 0 };
    row.sales += 1;
    row.total += s.total;
    periods.set(k, row);
  }

  type ProductRow = { productId: number; sku: string; product: string; category: string | null; quantity: number; revenue: number; cost: number; costKnown: boolean };
  const products = new Map<string, ProductRow>();
  type NamedRow = { name: string; quantity: number; revenue: number; cost: number; costKnown: boolean };
  const categories = new Map<string, NamedRow>();
  for (const i of items) {
    const c = i.unitCost * i.quantity;
    group(products, String(i.productId), () => ({ productId: i.productId, sku: i.sku, product: i.product, category: i.category, quantity: 0, revenue: 0, cost: 0, costKnown: true }), (r) => {
      r.quantity += i.quantity;
      r.revenue += i.revenue;
      r.cost += c;
      if (i.unitCost <= 0) r.costKnown = false;
    });
    group(categories, i.category ?? 'Sin categoría', () => ({ name: i.category ?? 'Sin categoría', quantity: 0, revenue: 0, cost: 0, costKnown: true }), (r) => {
      r.quantity += i.quantity;
      r.revenue += i.revenue;
      r.cost += c;
      if (i.unitCost <= 0) r.costKnown = false;
    });
  }

  const sellers = new Map<string, { name: string; sales: number; total: number }>();
  for (const s of sales) {
    const row = sellers.get(s.seller) ?? { name: s.seller, sales: 0, total: 0 };
    row.sales += 1;
    row.total += s.total;
    sellers.set(s.seller, row);
  }

  // Si alguna venta del grupo no tiene costo, la ganancia del grupo no se puede calcular
  const withProfit = <T extends { revenue: number; cost: number; costKnown: boolean }>(r: T) => ({
    ...r,
    revenue: round(r.revenue),
    cost: round(r.cost),
    profit: r.costKnown ? round(r.revenue - r.cost) : null,
  });

  return {
    totals: {
      sales: sales.length,
      units: items.reduce((s, i) => s + i.quantity, 0),
      revenue: round(revenue),
      tax: round(sales.reduce((s, x) => s + x.tax, 0)),
      total: round(sales.reduce((s, x) => s + x.total, 0)),
      averageTicket: sales.length ? round(sales.reduce((s, x) => s + x.total, 0) / sales.length) : 0,
      cost: round(cost),
      profit: round(profit),
      /** % de ganancia sobre las ventas que tienen costo conocido */
      margin: revenueWithCost > 0 ? round((profit / revenueWithCost) * 100) : null,
      /** líneas vendidas sin costo registrado (su ganancia no se puede calcular) */
      itemsWithoutCost: items.length - knownCostItems.length,
    },
    groupedBy: byMonth ? 'month' : 'day',
    periods: [...periods.values()].sort((a, b) => a.period.localeCompare(b.period)).map((p) => ({ ...p, total: round(p.total) })),
    products: [...products.values()].map(withProfit).sort((a, b) => b.revenue - a.revenue),
    categories: [...categories.values()].map(withProfit).sort((a, b) => b.revenue - a.revenue),
    sellers: [...sellers.values()].map((r) => ({ ...r, total: round(r.total) })).sort((a, b) => b.total - a.total),
  };
}
