import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DAY_MS, dayKeyBogota, parseDayBogota, startOfDayBogota, startOfMonthBogota } from '../common/dates';
import { buildSalesReport } from './sales-report';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async summary(now = new Date()) {
    const today = startOfDayBogota(now);
    const month = startOfMonthBogota(now);
    const weekStart = new Date(today.getTime() - 6 * DAY_MS);
    const completed = { status: 'COMPLETED' as const };

    const [todayAgg, monthAgg, weekSales, topItems, products, customers] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { ...completed, createdAt: { gte: today } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.sale.aggregate({
        where: { ...completed, createdAt: { gte: month } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.sale.findMany({
        where: { ...completed, createdAt: { gte: weekStart } },
        select: { total: true, createdAt: true },
      }),
      this.prisma.saleItem.groupBy({
        by: ['productId'],
        where: { sale: { ...completed, createdAt: { gte: month } } },
        _sum: { quantity: true, subtotal: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 5,
      }),
      this.prisma.product.findMany({
        where: { active: true },
        select: { id: true, sku: true, name: true, stock: true, minStock: true },
        orderBy: { stock: 'asc' },
      }),
      this.prisma.customer.count({ where: { active: true } }),
    ]);

    // Ventas por día de los últimos 7 días (incluye días sin ventas)
    const byDay = new Map<string, number>();
    for (let i = 0; i < 7; i++) byDay.set(dayKeyBogota(new Date(weekStart.getTime() + i * DAY_MS)), 0);
    for (const s of weekSales) {
      const key = dayKeyBogota(s.createdAt);
      byDay.set(key, (byDay.get(key) ?? 0) + Number(s.total));
    }

    const names = new Map(
      (
        await this.prisma.product.findMany({
          where: { id: { in: topItems.map((t) => t.productId) } },
          select: { id: true, name: true },
        })
      ).map((p) => [p.id, p.name]),
    );

    return {
      today: { count: todayAgg._count, total: Number(todayAgg._sum.total ?? 0) },
      month: { count: monthAgg._count, total: Number(monthAgg._sum.total ?? 0) },
      last7Days: [...byDay].map(([day, total]) => ({ day, total })),
      topProducts: topItems.map((t) => ({
        productId: t.productId,
        name: names.get(t.productId) ?? `Producto ${t.productId}`,
        quantity: t._sum.quantity ?? 0,
        subtotal: Number(t._sum.subtotal ?? 0),
      })),
      lowStock: products.filter((p) => p.stock <= p.minStock),
      activeProducts: products.length,
      activeCustomers: customers,
    };
  }

  /** Reporte de ventas completadas entre dos días (YYYY-MM-DD, hora Colombia, inclusive). */
  async sales(from: string, to: string) {
    const gte = parseDayBogota(from);
    const lt = new Date(parseDayBogota(to).getTime() + DAY_MS);
    const where = { status: 'COMPLETED' as const, createdAt: { gte, lt } };

    const sales = await this.prisma.sale.findMany({
      where,
      select: {
        id: true, createdAt: true, subtotal: true, tax: true, total: true, paymentMethod: true,
        user: { select: { name: true } },
        customer: { select: { name: true } },
        items: {
          select: {
            quantity: true, subtotal: true, unitCost: true,
            product: { select: { id: true, sku: true, name: true, category: { select: { name: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const report = buildSalesReport(
      sales.map((s) => ({
        id: s.id, createdAt: s.createdAt, seller: s.user.name, customer: s.customer?.name ?? null,
        subtotal: Number(s.subtotal), tax: Number(s.tax), total: Number(s.total),
      })),
      sales.flatMap((s) =>
        s.items.map((i) => ({
          saleId: s.id, createdAt: s.createdAt, seller: s.user.name,
          productId: i.product.id, sku: i.product.sku, product: i.product.name, category: i.product.category?.name ?? null,
          quantity: i.quantity, revenue: Number(i.subtotal), unitCost: Number(i.unitCost),
        })),
      ),
      gte,
      lt,
    );

    // Detalle de cada venta para exportar
    const detail = sales.map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      seller: s.user.name,
      customer: s.customer?.name ?? null,
      units: s.items.reduce((n, i) => n + i.quantity, 0),
      subtotal: Number(s.subtotal),
      tax: Number(s.tax),
      total: Number(s.total),
      paymentMethod: s.paymentMethod,
    }));
    // Cuánto se vendió por cada forma de pago
    const byPayment: Record<string, { sales: number; total: number }> = {};
    for (const s of detail) {
      const b = (byPayment[s.paymentMethod] ??= { sales: 0, total: 0 });
      b.sales += 1;
      b.total = Math.round((b.total + s.total) * 100) / 100;
    }
    return { from, to, ...report, byPayment, salesDetail: detail };
  }
}
