import { jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import type { PrismaService } from './prisma/prisma.service';

function controllerWith(queryRaw: () => Promise<unknown>) {
  const prisma = { $queryRaw: jest.fn(queryRaw) };
  return new AppController(new AppService(prisma as unknown as PrismaService));
}

describe('AppController', () => {
  it('la raíz indica dónde están la documentación y el estado', () => {
    expect(controllerWith(async () => 1).root()).toEqual({ name: 'Phalafito API', docs: '/docs', health: '/health' });
  });

  it('/health responde ok cuando la base contesta', async () => {
    await expect(controllerWith(async () => [{ '?column?': 1 }]).health()).resolves.toMatchObject({ status: 'ok', db: 'ok' });
  });

  it('/health responde 503 cuando la base no contesta', async () => {
    await expect(
      controllerWith(async () => {
        throw new Error('caída');
      }).health(),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
