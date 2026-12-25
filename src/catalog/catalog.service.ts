import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QueryCatalogDto } from './dto/query-catalog.dto';

// Solo campos seguros: NO purchasePrice, NO minStock y, en Phalafito, tampoco el precio
const select = {
  id: true,
  name: true,
  description: true,
  shortDescription: true,
  brand: true,
  warranty: true,
  specs: true,
  imageUrl: true,
  stock: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.ProductSelect;

@Injectable()
export class CatalogService {
  constructor(private prisma: PrismaService) {}

  // Se quita el stock exacto y se expone solo inStock
  private toPublic({ stock, ...rest }: any) {
    return { ...rest, inStock: stock > 0 };
  }

  async findAll(q: QueryCatalogDto) {
    const { search, categoryId, brand, page = 1, limit = 12 } = q;

    const where: Prisma.ProductWhereInput = {
      active: true,
      ...(categoryId && { categoryId }),
      ...(brand && { brand: { equals: brand, mode: 'insensitive' } }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { brand: { contains: search, mode: 'insensitive' } },
          { shortDescription: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [total, items] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        select,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      data: items.map((p) => this.toPublic(p)),
      meta: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: number) {
    const p = await this.prisma.product.findFirst({
      where: { id, active: true },
      select,
    });
    if (!p) throw new NotFoundException('Producto no encontrado');
    return this.toPublic(p);
  }
    findCategories() {
    return this.prisma.category.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }
}