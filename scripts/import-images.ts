/**
 * Asigna fotos a productos en lote.
 *
 *   npx tsx scripts/import-images.ts carpeta-de-fotos [--reemplazar]
 *
 * La carpeta debe tener:
 *   - las imágenes (jpg, png o webp)
 *   - asignacion.csv con columnas: sku, imagen   (imagen = nombre del archivo en la carpeta)
 *
 * - Cada imagen se guarda una sola vez (en ./uploads o en Cloudinary si existe CLOUDINARY_URL)
 *   y se reutiliza para todos los productos que la usan.
 * - Por defecto NO toca productos que ya tienen foto; con --reemplazar sí las cambia.
 */
import 'dotenv/config';
import { readFileSync, existsSync } from 'fs';
import { extname, join } from 'path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { ImageStorageService } from '../src/common/image-storage.service';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

async function main() {
  const dir = process.argv[2];
  const replace = process.argv.includes('--reemplazar');
  if (!dir) throw new Error('Uso: npx tsx scripts/import-images.ts carpeta-de-fotos [--reemplazar]');
  const csvPath = join(dir, 'asignacion.csv');
  if (!existsSync(csvPath)) throw new Error(`No encontré ${csvPath}`);

  const lines = readFileSync(csvPath, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const iSku = header.indexOf('sku');
  const iImg = header.indexOf('imagen');
  if (iSku < 0 || iImg < 0) throw new Error('asignacion.csv debe tener las columnas sku e imagen');

  // imagen -> lista de SKUs
  const byImage = new Map<string, string[]>();
  for (const line of lines.slice(1)) {
    const cols = line.split(',');
    const sku = cols[iSku]?.trim();
    const img = cols[iImg]?.trim();
    if (!sku || !img) continue;
    byImage.set(img, [...(byImage.get(img) ?? []), sku]);
  }

  const storage = new ImageStorageService();
  let updated = 0;
  let skipped = 0;
  const missing: string[] = [];

  for (const [img, skus] of byImage) {
    const file = join(dir, img);
    const mimetype = MIME[extname(img).toLowerCase()];
    if (!existsSync(file) || !mimetype) {
      missing.push(img);
      continue;
    }
    const targets = await prisma.product.findMany({
      where: { sku: { in: skus }, ...(replace ? {} : { imageUrl: null }) },
      select: { id: true },
    });
    skipped += skus.length - targets.length;
    if (targets.length === 0) continue;

    const buffer = readFileSync(file);
    const imageUrl = await storage.save({ buffer, mimetype, originalname: img } as Express.Multer.File);
    const res = await prisma.product.updateMany({ where: { id: { in: targets.map((t) => t.id) } }, data: { imageUrl } });
    updated += res.count;
    console.log(`  ${img}: ${res.count} producto(s)`);
  }

  console.log(`Listo: ${updated} productos con foto nueva, ${skipped} se dejaron como estaban.`);
  if (missing.length) console.log(`No encontré estas imágenes: ${missing.join(', ')}`);
}

main().finally(() => prisma.$disconnect());
