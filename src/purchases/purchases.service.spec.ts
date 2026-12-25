import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PurchasesService } from './purchases.service';
import type { PrismaService } from '../prisma/prisma.service';

function fakeDb() {
  const products = [
    { id: 1, stock: 2, purchasePrice: 0 },
    { id: 2, stock: 0, purchasePrice: 900 },
  ];
  const suppliers = [{ id: 5, name: 'SolarMax' }];
  const purchases: any[] = [];
  const movements: any[] = [];
  const tx = {
    supplier: { findUnique: jest.fn(async ({ where }: any) => suppliers.find((s) => s.id === where.id) ?? null) },
    product: {
      findMany: jest.fn(async ({ where }: any) => products.filter((p) => where.id.in.includes(p.id))),
      update: jest.fn(async ({ where, data }: any) => {
        const p = products.find((x) => x.id === where.id)!;
        p.stock += data.stock.increment;
        if (data.purchasePrice !== undefined) p.purchasePrice = data.purchasePrice;
        return p;
      }),
    },
    purchase: {
      create: jest.fn(async ({ data }: any) => {
        const p = { id: purchases.length + 1, ...data };
        purchases.push(p);
        return p;
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => purchases.find((p) => p.id === where.id)),
    },
    inventoryMovement: { create: jest.fn(async ({ data }: any) => movements.push(data)) },
  };
  const prisma = { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) };
  return { service: new PurchasesService(prisma as unknown as PrismaService), products, purchases, movements };
}

describe('PurchasesService.create', () => {
  it('suma el stock, calcula el total, actualiza el costo y registra entradas con proveedor', async () => {
    const db = fakeDb();
    const p = await db.service.create(
      {
        supplierId: 5,
        invoiceNumber: ' FAC-9 ',
        items: [
          { productId: 1, quantity: 10, unitCost: 1500.5 },
          { productId: 2, quantity: 3, unitCost: 1000 },
        ],
      },
      7,
    );
    expect(p.total).toBe(18005); // 10 × 1.500,50 + 3 × 1.000
    expect(p.invoiceNumber).toBe('FAC-9');
    expect(db.products).toEqual([
      { id: 1, stock: 12, purchasePrice: 1500.5 },
      { id: 2, stock: 3, purchasePrice: 1000 },
    ]);
    expect(db.movements[0]).toMatchObject({ type: 'IN', quantity: 10, supplierId: 5, purchaseId: 1, userId: 7, reason: 'Compra #1 (factura FAC-9)' });
  });

  it('con updateCost=false sube el stock pero deja el costo como estaba', async () => {
    const db = fakeDb();
    await db.service.create({ updateCost: false, items: [{ productId: 2, quantity: 1, unitCost: 5000 }] }, 1);
    expect(db.products[1]).toEqual({ id: 2, stock: 1, purchasePrice: 900 });
  });

  it('rechaza productos repetidos, productos y proveedores que no existen', async () => {
    const db = fakeDb();
    await expect(
      db.service.create({ items: [{ productId: 1, quantity: 1, unitCost: 1 }, { productId: 1, quantity: 2, unitCost: 1 }] }, 1),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(db.service.create({ items: [{ productId: 99, quantity: 1, unitCost: 1 }] }, 1)).rejects.toThrow('99');
    await expect(db.service.create({ supplierId: 77, items: [{ productId: 1, quantity: 1, unitCost: 1 }] }, 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(db.products[0].stock).toBe(2);
  });
});
