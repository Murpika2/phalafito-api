import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SalesService } from './sales.service';
import type { PrismaService } from '../prisma/prisma.service';

type Product = { id: number; name: string; active: boolean; stock: number; salePrice: number; taxRate: number; purchasePrice: number };

/** Base de datos de mentira en memoria, con las operaciones que usa SalesService */
function fakeDb(products: Product[]) {
  const sales: any[] = [];
  const movements: any[] = [];
  const tx = {
    product: {
      findUnique: jest.fn(async ({ where }: any) => products.find((p) => p.id === where.id) ?? null),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const p = products.find((x) => x.id === where.id && x.stock >= where.stock.gte);
        if (!p) return { count: 0 };
        p.stock -= data.stock.decrement;
        return { count: 1 };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const p = products.find((x) => x.id === where.id)!;
        if (data.stock?.increment) p.stock += data.stock.increment;
        return p;
      }),
    },
    sale: {
      create: jest.fn(async ({ data }: any) => {
        const sale = { id: sales.length + 1, status: 'COMPLETED', ...data, items: data.items.create };
        sales.push(sale);
        return sale;
      }),
      findUnique: jest.fn(async ({ where }: any) => sales.find((s) => s.id === where.id) ?? null),
      update: jest.fn(async ({ where, data }: any) => Object.assign(sales.find((s) => s.id === where.id), data)),
    },
    inventoryMovement: { create: jest.fn(async ({ data }: any) => movements.push(data)) },
  };
  const prisma = { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) };
  return { service: new SalesService(prisma as unknown as PrismaService), products, sales, movements, tx };
}

const panel = (): Product => ({ id: 1, name: 'Panel', active: true, stock: 5, salePrice: 100000, taxRate: 19, purchasePrice: 60000 });
const cable = (): Product => ({ id: 2, name: 'Cable', active: true, stock: 100, salePrice: 2500.5, taxRate: 19, purchasePrice: 0 });

describe('SalesService.create', () => {
  it('calcula subtotal, IVA 19 % y total, descuenta stock y guarda el costo', async () => {
    const db = fakeDb([panel(), cable()]);
    const sale = await db.service.create({ items: [{ productId: 1, quantity: 2 }, { productId: 2, quantity: 3 }] }, 9);

    expect(sale.subtotal).toBe(207501.5); // 2 × 100.000 + 3 × 2.500,50
    expect(sale.tax).toBe(39425.29); // 19 % redondeado a centavos
    expect(sale.total).toBe(246926.79);
    expect(db.products[0].stock).toBe(3);
    expect(db.products[1].stock).toBe(97);
    expect(sale.items.create ?? sale.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ productId: 1, unitPrice: 100000, unitCost: 60000, taxRate: 19 })]),
    );
    expect(db.movements).toEqual([
      expect.objectContaining({ type: 'OUT', quantity: 2, productId: 1, saleId: 1, userId: 9, reason: 'Venta #1' }),
      expect.objectContaining({ type: 'OUT', quantity: 3, productId: 2, saleId: 1 }),
    ]);
  });

  it('cobra IVA solo a los productos que lo tienen', async () => {
    const db = fakeDb([panel(), { ...cable(), taxRate: 0 }]);
    const sale = await db.service.create({ items: [{ productId: 1, quantity: 1 }, { productId: 2, quantity: 2 }] }, 9);

    expect(sale.subtotal).toBe(105001); // 100.000 + 2 × 2.500,50
    expect(sale.tax).toBe(19000); // 19 % solo del panel; el cable es sin IVA
    expect(sale.total).toBe(124001);
    expect(sale.items.create ?? sale.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ productId: 2, taxRate: 0 })]),
    );
  });

  it('permite escoger el IVA al vender y guarda el método de pago', async () => {
    const db = fakeDb([panel()]);
    const sale = await db.service.create({ items: [{ productId: 1, quantity: 1, taxRate: 0 }], paymentMethod: 'NEQUI' }, 9);
    expect(sale.tax).toBe(0); // el producto tiene IVA 19 %, pero se vendió sin IVA
    expect(sale.total).toBe(100000);
    expect(sale.paymentMethod).toBe('NEQUI');
    const sinMetodo = await db.service.create({ items: [{ productId: 1, quantity: 1 }] }, 9);
    expect(sinMetodo.paymentMethod).toBe('EFECTIVO');
    expect(sinMetodo.tax).toBe(19000);
  });

  it('rechaza vender más de lo que hay', async () => {
    const db = fakeDb([panel()]);
    await expect(db.service.create({ items: [{ productId: 1, quantity: 6 }] }, 1)).rejects.toThrow('Stock insuficiente');
    expect(db.products[0].stock).toBe(5);
  });

  it('rechaza productos inactivos o inexistentes', async () => {
    const db = fakeDb([{ ...panel(), active: false }]);
    await expect(db.service.create({ items: [{ productId: 1, quantity: 1 }] }, 1)).rejects.toBeInstanceOf(NotFoundException);
    await expect(db.service.create({ items: [{ productId: 99, quantity: 1 }] }, 1)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('si otra venta se llevó el stock al mismo tiempo, falla en vez de dejarlo negativo', async () => {
    const db = fakeDb([panel()]);
    // La lectura ve 5 unidades, pero justo antes de descontar otra venta las dejó en 1
    db.tx.product.findUnique.mockImplementationOnce(async () => ({ ...panel() }));
    db.products[0].stock = 1;
    await expect(db.service.create({ items: [{ productId: 1, quantity: 3 }] }, 1)).rejects.toThrow('otra venta');
    expect(db.products[0].stock).toBe(1);
  });
});

describe('SalesService.cancel', () => {
  it('devuelve el stock y registra la entrada', async () => {
    const db = fakeDb([panel()]);
    await db.service.create({ items: [{ productId: 1, quantity: 2 }] }, 1);
    await db.service.cancel(1, 7);
    expect(db.products[0].stock).toBe(5);
    expect(db.sales[0].status).toBe('CANCELLED');
    expect(db.movements.at(-1)).toMatchObject({ type: 'IN', quantity: 2, reason: 'Cancelación venta #1', userId: 7 });
  });

  it('no deja anular dos veces', async () => {
    const db = fakeDb([panel()]);
    await db.service.create({ items: [{ productId: 1, quantity: 2 }] }, 1);
    await db.service.cancel(1, 1);
    await expect(db.service.cancel(1, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(db.products[0].stock).toBe(5);
  });
});
