import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { DAY_MS, parseDayBogota } from '../common/dates';

const include = {
  supplier: { select: { id: true, name: true, nit: true } },
  user: { select: { id: true, name: true } },
  items: { include: { product: { select: { id: true, sku: true, name: true } } } },
};

@Injectable()
export class PurchasesService {
  constructor(private prisma: PrismaService) {}

  /** Registra la compra: sube el stock, guarda movimientos de entrada y (por defecto) actualiza el costo. */
  async create(dto: CreatePurchaseDto, userId: number) {
    const ids = dto.items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Hay productos repetidos en la compra; suma las cantidades en una sola línea');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.supplierId) {
        const supplier = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
        if (!supplier) throw new NotFoundException(`Proveedor ${dto.supplierId} no encontrado`);
      }

      const products = await tx.product.findMany({ where: { id: { in: ids } }, select: { id: true } });
      const missing = ids.filter((id) => !products.some((p) => p.id === id));
      if (missing.length) throw new NotFoundException(`Productos no encontrados: ${missing.join(', ')}`);

      const items = dto.items.map((i) => ({
        productId: i.productId,
        quantity: i.quantity,
        unitCost: i.unitCost,
        subtotal: Math.round(i.unitCost * i.quantity * 100) / 100,
      }));
      const total = Math.round(items.reduce((s, i) => s + i.subtotal, 0) * 100) / 100;

      const purchase = await tx.purchase.create({
        data: {
          supplierId: dto.supplierId,
          invoiceNumber: dto.invoiceNumber?.trim() || null,
          notes: dto.notes?.trim() || null,
          total,
          userId,
          items: { create: items },
        },
      });

      for (const i of items) {
        await tx.product.update({
          where: { id: i.productId },
          data: {
            stock: { increment: i.quantity },
            ...(dto.updateCost !== false ? { purchasePrice: i.unitCost } : {}),
          },
        });
        await tx.inventoryMovement.create({
          data: {
            type: 'IN',
            quantity: i.quantity,
            reason: `Compra #${purchase.id}${dto.invoiceNumber ? ` (factura ${dto.invoiceNumber.trim()})` : ''}`,
            productId: i.productId,
            supplierId: dto.supplierId,
            purchaseId: purchase.id,
            userId,
          },
        });
      }

      return tx.purchase.findUniqueOrThrow({ where: { id: purchase.id }, include });
    });
  }

  /** from/to: 'YYYY-MM-DD' en hora de Colombia, ambos inclusive. */
  findAll(from?: string, to?: string, supplierId?: number) {
    const createdAt: { gte?: Date; lt?: Date } = {};
    if (from) createdAt.gte = parseDayBogota(from);
    if (to) createdAt.lt = new Date(parseDayBogota(to).getTime() + DAY_MS);
    return this.prisma.purchase.findMany({
      where: { ...(from || to ? { createdAt } : {}), ...(supplierId ? { supplierId } : {}) },
      include,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number) {
    const purchase = await this.prisma.purchase.findUnique({ where: { id }, include });
    if (!purchase) throw new NotFoundException(`Compra ${id} no encontrada`);
    return purchase;
  }
}
