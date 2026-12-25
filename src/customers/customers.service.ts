import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateCustomerDto) {
    await this.assertDocumentAvailable(dto.document);
    return this.prisma.customer.create({ data: dto });
  }

  findAll(includeInactive = false) {
    return this.prisma.customer.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: number) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException(`Cliente ${id} no encontrado`);
    return customer;
  }

  async update(id: number, dto: UpdateCustomerDto) {
    await this.findOne(id);
    await this.assertDocumentAvailable(dto.document, id);
    return this.prisma.customer.update({ where: { id }, data: dto });
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.customer.update({ where: { id }, data: { active: false } });
  }

  async findSales(id: number) {
    await this.findOne(id);
    return this.prisma.sale.findMany({
      where: { customerId: id },
      include: { items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async assertDocumentAvailable(document?: string | null, currentId?: number) {
    if (!document) return;
    const existing = await this.prisma.customer.findUnique({ where: { document } });
    if (existing && existing.id !== currentId) {
      throw new ConflictException('Ya existe un cliente con ese documento');
    }
  }
}