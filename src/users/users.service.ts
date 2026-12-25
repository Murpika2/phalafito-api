import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('El correo ya está registrado');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        passwordHash,
        role: dto.role,
      },
    });
    return this.sanitize(user);
  }

  async findAll(includeInactive = false) {
    const users = await this.prisma.user.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: { name: 'asc' },
    });
    return users.map((u) => this.sanitize(u));
  }

  async findOne(id: number) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException(`Usuario ${id} no encontrado`);
    return this.sanitize(user);
  }

  /** Cambia la propia contraseña verificando la actual. */
  async changeOwnPassword(id: number, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user || !user.active) throw new NotFoundException('Usuario no encontrado');
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException('La nueva contraseña debe ser distinta a la actual');
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), passwordChangedAt: new Date() },
    });
    return this.sanitize(updated);
  }

  // Usado internamente por Auth; sí incluye passwordHash
  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async update(id: number, dto: UpdateUserDto, currentUserId?: number) {
    const current = await this.findOne(id);
    // Un admin no puede quitarse su propio rol (se quedaría sin acceso)
    if (id === currentUserId && dto.role && dto.role !== current.role) {
      throw new BadRequestException('No puedes cambiar tu propio rol');
    }
    if (id === currentUserId && dto.active === false) {
      throw new BadRequestException('No puedes desactivar tu propio usuario');
    }
    if (dto.email && dto.email !== current.email) {
      const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
      if (existing) throw new ConflictException('El correo ya está registrado');
    }
    const data: any = { ...dto };
    if (dto.password) {
      data.passwordHash = await bcrypt.hash(dto.password, 10);
      data.passwordChangedAt = new Date(); // cierra las sesiones abiertas de ese usuario
      delete data.password;
    }
    const user = await this.prisma.user.update({ where: { id }, data });
    return this.sanitize(user);
  }

  async remove(id: number, currentUserId?: number) {
    if (id === currentUserId) {
      throw new BadRequestException('No puedes desactivar tu propio usuario');
    }
    await this.findOne(id);
    const user = await this.prisma.user.update({ where: { id }, data: { active: false } });
    return this.sanitize(user);
  }

  private sanitize(user: any) {
    const { passwordHash: _passwordHash, passwordChangedAt: _changedAt, ...rest } = user;
    return rest;
  }
}