import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInventoryMovementDto, MovementType } from './dto/create-inventory-movement.dto';

@Injectable()
export class InventoryMovementsService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateInventoryMovementDto, userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: dto.productId } });
      if (!product) throw new NotFoundException(`Producto ${dto.productId} no encontrado`);

      let newStock: number;
      if (dto.type === MovementType.IN) {
        newStock = product.stock + dto.quantity;
      } else if (dto.type === MovementType.OUT) {
        newStock = product.stock - dto.quantity;
        if (newStock < 0) {
          throw new BadRequestException(
            `Stock insuficiente: hay ${product.stock}, se intentan sacar ${dto.quantity}`,
          );
        }
      } else {
        // ADJUSTMENT: la cantidad es el nuevo stock absoluto, no un delta
        newStock = dto.quantity;
      }

      await tx.product.update({
        where: { id: dto.productId },
        data: { stock: newStock },
      });

      return tx.inventoryMovement.create({
        data: {
          type: dto.type,
          quantity: dto.quantity,
          reason: dto.reason,
          productId: dto.productId,
          supplierId: dto.supplierId,
          userId,
        },
        include: { product: true, supplier: true },
      });
    });
  }

  findAll() {
    return this.prisma.inventoryMovement.findMany({
      include: { product: true, supplier: true, user: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number) {
    const movement = await this.prisma.inventoryMovement.findUnique({
      where: { id },
      include: { product: true, supplier: true, user: { select: { id: true, name: true } } },
    });
    if (!movement) throw new NotFoundException(`Movimiento ${id} no encontrado`);
    return movement;
  }

  findByProduct(productId: number) {
    return this.prisma.inventoryMovement.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
    });
  }
}