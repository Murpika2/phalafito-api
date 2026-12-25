import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { DAY_MS, parseDayBogota } from '../common/dates';

@Injectable()
export class SalesService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateSaleDto, userId: number) {
    return this.prisma.$transaction(async (tx) => {
      let subtotal = 0;
      let tax = 0;
      const itemsData: any[] = [];
      const movementsData: any[] = [];

      for (const item of dto.items) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product || !product.active) {
          throw new NotFoundException(`Producto ${item.productId} no encontrado`);
        }
        if (product.stock < item.quantity) {
          throw new BadRequestException(
            `Stock insuficiente para "${product.name}": hay ${product.stock}, se piden ${item.quantity}`,
          );
        }

        const unitPrice = Number(product.salePrice);
        const lineSubtotal = Math.round(unitPrice * item.quantity * 100) / 100;
        subtotal += lineSubtotal;
        const rate = item.taxRate ?? Number(product.taxRate); // el que se escogió al vender, o el del producto
        tax += (lineSubtotal * rate) / 100;

        itemsData.push({
          productId: product.id,
          quantity: item.quantity,
          unitPrice,
          unitCost: Number(product.purchasePrice), // costo de ese momento, para la ganancia
          taxRate: rate,
          subtotal: lineSubtotal,
        });

        // Descuenta solo si todavía hay stock: si otra venta se llevó las unidades
        // al mismo tiempo, esta falla en vez de dejar el stock en negativo
        const { count } = await tx.product.updateMany({
          where: { id: product.id, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (count === 0) {
          throw new BadRequestException(`Stock insuficiente para "${product.name}": otra venta lo acaba de usar`);
        }

        movementsData.push({ productId: product.id, quantity: item.quantity });
      }

      subtotal = Math.round(subtotal * 100) / 100;
      tax = Math.round(tax * 100) / 100;
      const total = Math.round((subtotal + tax) * 100) / 100;

      const sale = await tx.sale.create({
        data: {
          customerId: dto.customerId,
          userId,
          subtotal,
          tax,
          paymentMethod: dto.paymentMethod ?? 'EFECTIVO',
          total,
          items: { create: itemsData },
        },
        include: { items: { include: { product: true } }, customer: true },
      });

      for (const mv of movementsData) {
        await tx.inventoryMovement.create({
          data: {
            type: 'OUT',
            quantity: mv.quantity,
            reason: `Venta #${sale.id}`,
            productId: mv.productId,
            saleId: sale.id,
            userId,
          },
        });
      }

      return sale;
    });
  }

  /** from/to: 'YYYY-MM-DD' en hora de Colombia, ambos inclusive. */
  findAll(from?: string, to?: string) {
    const createdAt: { gte?: Date; lt?: Date } = {};
    if (from) createdAt.gte = parseDayBogota(from);
    if (to) createdAt.lt = new Date(parseDayBogota(to).getTime() + DAY_MS);
    return this.prisma.sale.findMany({
      where: from || to ? { createdAt } : {},
      include: { items: { include: { product: true } }, customer: true, user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: { items: { include: { product: true } }, customer: true, user: { select: { id: true, name: true } } },
    });
    if (!sale) throw new NotFoundException(`Venta ${id} no encontrada`);
    return sale;
  }

  async cancel(id: number, userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({ where: { id }, include: { items: true } });
      if (!sale) throw new NotFoundException(`Venta ${id} no encontrada`);
      if (sale.status === 'CANCELLED') {
        throw new BadRequestException('Esta venta ya está cancelada');
      }

      for (const item of sale.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
        await tx.inventoryMovement.create({
          data: {
            type: 'IN',
            quantity: item.quantity,
            reason: `Cancelación venta #${sale.id}`,
            productId: item.productId,
            saleId: sale.id,
            userId,
          },
        });
      }

      return tx.sale.update({ where: { id }, data: { status: 'CANCELLED' } });
    });
  }
}