import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { BulkPricesDto } from './dto/bulk-prices.dto';
import { withTax, netOf } from '../sales/tax';

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) { }

  create(dto: CreateProductDto) {
    return this.prisma.product.create({ data: dto });
  }

    findAll(includeInactive = false) {
    return this.prisma.product.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: number) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException(`Producto ${id} no encontrado`);
    return product;
  }

  async update(id: number, dto: UpdateProductDto) {
    await this.findOne(id);
    return this.prisma.product.update({ where: { id }, data: dto });
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.product.update({ where: { id }, data: { active: false } });
  }
  /**
   * Actualiza precios por SKU (para cargar costos desde Excel).
   * Un producto sin precio de venta que lo recibe queda activo para poder venderse.
   */
  async bulkPrices(dto: BulkPricesDto) {
    const skus = dto.items.map((i) => i.sku.trim());
    const existing = await this.prisma.product.findMany({
      where: { sku: { in: skus } },
      select: { id: true, sku: true, salePrice: true, taxRate: true, purchasePrice: true },
    });
    const bySku = new Map(existing.map((p) => [p.sku, p]));
    const notFound: string[] = [];
    let updated = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        const p = bySku.get(item.sku.trim());
        if (!p) {
          notFound.push(item.sku);
          continue;
        }
        const data: { purchasePrice?: number; salePrice?: number; active?: boolean } = {};
        if (item.purchasePrice !== undefined && item.purchasePrice !== Number(p.purchasePrice)) {
          data.purchasePrice = item.purchasePrice;
        }
        // El precio final del archivo viene redondeado: solo se cambia si difiere en $1 o más
        const rate = Number(p.taxRate);
        const currentWithIva = withTax(Number(p.salePrice), rate);
        if (item.salePriceWithIva !== undefined && item.salePriceWithIva > 0 && Math.abs(item.salePriceWithIva - currentWithIva) >= 1) {
          data.salePrice = netOf(item.salePriceWithIva, rate);
          if (Number(p.salePrice) <= 0) data.active = true;
        }
        if (Object.keys(data).length === 0) continue;
        await tx.product.update({ where: { id: p.id }, data });
        updated++;
      }
    });
    return { updated, notFound };
  }

  async findLowStock() {
    const products = await this.prisma.product.findMany({
      where: { active: true },
      orderBy: { stock: 'asc' },
    });
    return products.filter((p) => p.stock <= p.minStock);
  }
}