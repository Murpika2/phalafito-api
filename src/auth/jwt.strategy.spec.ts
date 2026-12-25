import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';
import type { PrismaService } from '../prisma/prisma.service';
import { STRONG_PASSWORD } from './password';

process.env.JWT_SECRET = 'prueba';

function strategyWith(user: unknown) {
  const prisma = { user: { findUnique: jest.fn(async () => user) } };
  return new JwtStrategy(prisma as unknown as PrismaService);
}

const base = { id: 1, email: 'a@x.co', role: 'SELLER', active: true, passwordChangedAt: null as Date | null };

describe('JwtStrategy', () => {
  it('usa el rol actual de la base, no el del token', async () => {
    const res = await strategyWith({ ...base, role: 'ADMIN' }).validate({ sub: 1, iat: 1000 });
    expect(res).toEqual({ userId: 1, email: 'a@x.co', role: 'ADMIN' });
  });

  it('rechaza a un usuario desactivado aunque su token no haya vencido', async () => {
    await expect(strategyWith({ ...base, active: false }).validate({ sub: 1, iat: 1000 })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rechaza sesiones iniciadas antes del cambio de contraseña', async () => {
    const changed = new Date('2026-11-11T12:00:00Z');
    const s = strategyWith({ ...base, passwordChangedAt: changed });
    const before = Math.floor(changed.getTime() / 1000) - 60;
    const after = Math.floor(changed.getTime() / 1000) + 5;
    await expect(s.validate({ sub: 1, iat: before })).rejects.toThrow('contraseña cambió');
    await expect(s.validate({ sub: 1, iat: after })).resolves.toMatchObject({ userId: 1 });
    // Un token del mismo segundo del cambio también queda inválido
    await expect(s.validate({ sub: 1, iat: Math.floor(changed.getTime() / 1000) })).rejects.toThrow('contraseña cambió');
  });
});

describe('STRONG_PASSWORD', () => {
  it.each([
    ['Admin12345', true],
    ['solarpanel7', true],
    ['12345678', false],
    ['soloLetras', false],
    ['ab12', false],
  ])('%s -> %s', (pwd, ok) => {
    expect(STRONG_PASSWORD.test(pwd)).toBe(ok);
  });
});
