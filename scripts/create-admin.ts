import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const email = process.env.ADMIN_EMAIL ?? 'admin@phalafito.com';
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('Define ADMIN_PASSWORD antes de ejecutar');

  const hash = await bcrypt.hash(password, 10);

  await prisma.user.upsert({
    where: { email },
    update: { passwordHash: hash, passwordChangedAt: new Date(), active: true },
    create: { name: 'Administrador', email, passwordHash: hash, role: 'ADMIN' },
  });

  console.log('Admin listo:', email);
}

main().finally(() => prisma.$disconnect());