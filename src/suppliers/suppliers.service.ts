import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateSupplierDto) {
    await this.assertNitAvailable(dto.nit);
    return this.prisma.supplier.create({ data: dto });
  }

  findAll(includeInactive = false) {
    return this.prisma.supplier.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: number) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new NotFoundException(`Proveedor ${id} no encontrado`);
    return supplier;
  }

  async update(id: number, dto: UpdateSupplierDto) {
    await this.findOne(id);
    await this.assertNitAvailable(dto.nit, id);
    return this.prisma.supplier.update({ where: { id }, data: dto });
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.supplier.update({ where: { id }, data: { active: false } });
  }

  private async assertNitAvailable(nit?: string | null, currentId?: number) {
    if (!nit) return;
    const existing = await this.prisma.supplier.findUnique({ where: { nit } });
    if (existing && existing.id !== currentId) {
      throw new ConflictException('Ya existe un proveedor con ese NIT');
    }
  }
}