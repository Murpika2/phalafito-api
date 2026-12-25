import { buildSalesReport, type ReportItem, type ReportSale } from './sales-report';

const d = (iso: string) => new Date(iso);

const sales: ReportSale[] = [
  { id: 1, createdAt: d('2026-10-01T15:00:00Z'), seller: 'Laura', customer: null, subtotal: 30000, tax: 5700, total: 35700 },
  { id: 2, createdAt: d('2026-10-02T15:00:00Z'), seller: 'Pedro', customer: 'Juan', subtotal: 10000, tax: 1900, total: 11900 },
];

const items: ReportItem[] = [
  // Venta 1: 2 paneles con costo conocido + 1 cable sin costo
  { saleId: 1, createdAt: sales[0].createdAt, seller: 'Laura', productId: 10, sku: 'P1', product: 'Panel', category: 'Solar', quantity: 2, revenue: 20000, unitCost: 6000 },
  { saleId: 1, createdAt: sales[0].createdAt, seller: 'Laura', productId: 20, sku: 'C1', product: 'Cable', category: 'Cables', quantity: 1, revenue: 10000, unitCost: 0 },
  // Venta 2: 1 panel
  { saleId: 2, createdAt: sales[1].createdAt, seller: 'Pedro', productId: 10, sku: 'P1', product: 'Panel', category: 'Solar', quantity: 1, revenue: 10000, unitCost: 6000 },
];

describe('buildSalesReport', () => {
  const r = buildSalesReport(sales, items, d('2026-10-01T05:00:00Z'), d('2026-10-31T05:00:00Z'));

  it('suma ventas, IVA y total', () => {
    expect(r.totals).toMatchObject({ sales: 2, units: 4, revenue: 40000, tax: 7600, total: 47600, averageTicket: 23800 });
  });

  it('calcula la ganancia solo con lo que tiene costo y avisa lo que falta', () => {
    // Paneles: ventas 30.000 - costo 18.000 = 12.000; el cable no cuenta
    expect(r.totals.cost).toBe(18000);
    expect(r.totals.profit).toBe(12000);
    expect(r.totals.margin).toBe(40);
    expect(r.totals.itemsWithoutCost).toBe(1);
  });

  it('agrupa por producto, categoría y vendedor', () => {
    expect(r.products[0]).toMatchObject({ product: 'Panel', quantity: 3, revenue: 30000, cost: 18000, profit: 12000 });
    expect(r.products[1]).toMatchObject({ product: 'Cable', profit: null });
    expect(r.categories.find((c) => c.name === 'Cables')?.profit).toBeNull();
    expect(r.sellers).toEqual([
      { name: 'Laura', sales: 1, total: 35700 },
      { name: 'Pedro', sales: 1, total: 11900 },
    ]);
  });

  it('agrupa por día en periodos cortos y por mes en periodos largos', () => {
    expect(r.groupedBy).toBe('day');
    expect(r.periods.map((p) => p.period)).toEqual(['2026-10-01', '2026-10-02']);
    const year = buildSalesReport(sales, items, d('2026-01-01T05:00:00Z'), d('2026-12-31T05:00:00Z'));
    expect(year.groupedBy).toBe('month');
    expect(year.periods).toEqual([{ period: '2026-10', sales: 2, total: 47600 }]);
  });

  it('sin ventas devuelve ceros sin dividir por cero', () => {
    const empty = buildSalesReport([], [], d('2026-10-01T05:00:00Z'), d('2026-10-02T05:00:00Z'));
    expect(empty.totals).toMatchObject({ sales: 0, total: 0, averageTicket: 0, margin: null });
  });
});
