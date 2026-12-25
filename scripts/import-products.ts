/**
 * Importa productos desde un CSV (por ejemplo, el inventario del mes).
 *
 *   npx tsx scripts/import-products.ts ruta/al/inventario.csv
 *
 * Columnas: sku, nombre, categoria, cantidad, precio, activo (si/no)
 * Opcionales: precio_compra, iva (si/no; si se omite, el producto lleva IVA 19 %)
 *
 * - Si el SKU ya existe, actualiza nombre, categoría, precio y stock (no borra fotos ni descripciones).
 * - El precio del CSV es el precio FINAL al público. Si el producto lleva IVA (columna iva),
 *   el sistema guarda el precio neto y calcula el IVA al vender.
 * - Con --solo-categorias solo se asigna la categoría de los productos que ya existen
 *   (no toca precios ni stock) y se borran las categorías que queden vacías.
 * - Cada cambio de stock queda registrado como movimiento de inventario.
 * - Se puede ejecutar varias veces sin duplicar productos.
 */
import 'dotenv/config';
import { readFileSync } from 'fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { netOf } from '../src/sales/tax';
import { PrismaClient } from '../src/generated/prisma/client';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/** Parser de CSV con soporte para comillas (los nombres traen comas y pulgadas "). */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);

  const [header, ...data] = rows;
  const keys = header.map((h) => h.trim().toLowerCase());
  return data.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

const toNumber = (v: string) => (v === '' ? NaN : Number(v.replace(/[$\s.]/g, '').replace(',', '.')));

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Uso: npx tsx scripts/import-products.ts ruta/al/archivo.csv');

  const rows = parseCsv(readFileSync(file, 'utf8').replace(/^﻿/, ''));
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', active: true }, orderBy: { id: 'asc' } });
  if (!admin) throw new Error('Primero crea un administrador (scripts/create-admin.ts)');

  const categories = new Map((await prisma.category.findMany()).map((c) => [c.name.toLowerCase(), c.id]));
  const categoryId = async (name: string) => {
    if (!name) return null;
    const found = categories.get(name.toLowerCase());
    if (found) return found;
    const created = await prisma.category.create({ data: { name } });
    categories.set(name.toLowerCase(), created.id);
    return created.id;
  };

  if (process.argv.includes('--solo-categorias')) {
    let changed = 0;
    const missing: string[] = [];
    for (const r of rows) {
      if (!r.sku || !r.categoria) continue;
      const catId = await categoryId(r.categoria);
      const { count } = await prisma.product.updateMany({ where: { sku: r.sku }, data: { categoryId: catId } });
      if (count === 0) missing.push(r.sku);
      else changed += count;
    }
    // Las categorías que quedaron sin productos se borran
    const empty = await prisma.category.findMany({ where: { products: { none: {} } }, select: { id: true, name: true } });
    await prisma.category.deleteMany({ where: { id: { in: empty.map((c) => c.id) } } });
    console.log(`Listo: ${changed} productos con categoría nueva. Categorías borradas por quedar vacías: ${empty.map((c) => c.name).join(', ') || 'ninguna'}.`);
    if (missing.length) console.log(`Estos SKU no existen en la base: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? '...' : ''}`);
    return;
  }

  let created = 0;
  let updated = 0;
  const errors: string[] = [];

  for (const [i, r] of rows.entries()) {
    const line = i + 2;
    const sku = r.sku;
    const name = r.nombre;
    const stock = Math.max(0, Math.floor(toNumber(r.cantidad) || 0));
    const price = toNumber(r.precio ?? r.precio_con_iva ?? ''); // precio_con_iva: nombre antiguo de la columna
    const purchase = toNumber(r.precio_compra ?? '');
    if (!sku || !name) {
      errors.push(`Fila ${line}: falta sku o nombre`);
      continue;
    }
    const hasPrice = Number.isFinite(price) && price > 0;
    // Sin precio no se puede vender: queda inactivo hasta que alguien lo complete
    const active = hasPrice && (r.activo ?? 'si').toLowerCase() !== 'no';
    const ivaCol = (r.iva ?? 'si').toLowerCase();
    const taxRate = ['no', 'n', '0', 'sin iva', 'sin'].includes(ivaCol) ? 0 : 19;
    const salePrice = hasPrice ? netOf(price, taxRate) : 0;

    try {
      const catId = await categoryId(r.categoria);
      const existing = await prisma.product.findUnique({ where: { sku } });
      await prisma.$transaction(async (tx) => {
        if (!existing) {
          const p = await tx.product.create({
            data: {
              sku,
              name,
              categoryId: catId,
              salePrice,
              taxRate,
              purchasePrice: Number.isFinite(purchase) ? purchase : 0,
              stock,
              active,
            },
          });
          if (stock > 0) {
            await tx.inventoryMovement.create({
              data: { type: 'IN', quantity: stock, reason: 'Inventario inicial (importación)', productId: p.id, userId: admin.id },
            });
          }
          created++;
        } else {
          await tx.product.update({
            where: { id: existing.id },
            data: {
              name,
              categoryId: catId,
              salePrice,
              taxRate,
              ...(Number.isFinite(purchase) ? { purchasePrice: purchase } : {}),
              stock,
              active,
            },
          });
          if (existing.stock !== stock) {
            await tx.inventoryMovement.create({
              data: { type: 'ADJUSTMENT', quantity: stock, reason: 'Ajuste por importación de inventario', productId: existing.id, userId: admin.id },
            });
          }
          updated++;
        }
      });
    } catch (e) {
      errors.push(`Fila ${line} (${sku}): ${(e as Error).message.split('\n')[0]}`);
    }
  }

  console.log(`Listo: ${created} productos creados, ${updated} actualizados, ${errors.length} con error.`);
  errors.forEach((e) => console.log('  -', e));
}

main().finally(() => prisma.$disconnect());
