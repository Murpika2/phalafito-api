import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from './dto/create-user.dto';

describe('UsersService', () => {
  let service: UsersService;
  const admin = { id: 1, name: 'Admin', email: 'admin@x.co', role: 'ADMIN', active: true, passwordHash: 'h' };
  const prisma = {
    user: {
      findUnique: jest.fn<(args: unknown) => Promise<unknown>>(),
      update: jest.fn<(args: unknown) => Promise<unknown>>(),
    },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('no deja que un usuario se desactive a sí mismo', async () => {
    await expect(service.remove(1, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('desactiva a otro usuario', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...admin, id: 2 });
    prisma.user.update.mockResolvedValue({ ...admin, id: 2, active: false });
    const res = await service.remove(2, 1);
    expect(res).not.toHaveProperty('passwordHash');
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 2 }, data: { active: false } });
  });

  it('no deja que un usuario cambie su propio rol', async () => {
    prisma.user.findUnique.mockResolvedValue(admin);
    await expect(service.update(1, { role: Role.SELLER }, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('permite editar el propio nombre si el rol no cambia', async () => {
    prisma.user.findUnique.mockResolvedValue(admin);
    prisma.user.update.mockResolvedValue({ ...admin, name: 'Nuevo' });
    await service.update(1, { name: 'Nuevo', role: Role.ADMIN }, 1);
    expect(prisma.user.update).toHaveBeenCalled();
  });

  it('rechaza un correo que ya usa otro usuario', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({ ...admin, id: 2, email: 'b@x.co' })
      .mockResolvedValueOnce(admin);
    await expect(service.update(2, { email: 'admin@x.co' }, 1)).rejects.toBeInstanceOf(ConflictException);
  });
});
