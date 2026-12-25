import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Lo que el chat muestra de un producto: solo datos públicos. */
export interface ChatProduct {
  id: number;
  nombre: string;
  categoria: string | null;
  disponible: boolean;
  imageUrl: string | null;
}

export interface ChatProductDetail extends ChatProduct {
  marca: string | null;
  garantia: string | null;
  descripcion: string | null;
  especificaciones: unknown;
}

const select = {
  id: true,
  name: true,
  brand: true,
  warranty: true,
  description: true,
  shortDescription: true,
  specs: true,
  imageUrl: true,
  salePrice: true,
  taxRate: true,
  stock: true,
  category: { select: { name: true } },
} satisfies Prisma.ProductSelect;

type Row = Prisma.ProductGetPayload<{ select: typeof select }>;

// Palabras que no ayudan a buscar
const STOPWORDS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'para', 'con', 'sin', 'por', 'y', 'o',
  'en', 'que', 'tienen', 'tiene', 'hay', 'busco', 'necesito', 'quiero', 'me', 'mi', 'su',
]);

// Variantes de escritura que aparecen en el inventario (o que usan los clientes)
const SINONIMOS: Record<string, string[]> = {
  breaker: ['breaker', 'breacker', 'breker', 'taco'],
  taco: ['breaker', 'breacker', 'breker', 'taco'],
  interruptor: ['interruptor', 'interuptor', 'nterruptor', 'swich', 'switch'],
  switch: ['switch', 'swich', 'interruptor'],
  swich: ['switch', 'swich', 'interruptor'],
  amperio: ['amp'],
  amp: ['amp'],
  foco: ['bombillo', 'foco'],
  bombilla: ['bombillo'],
  enchufe: ['toma', 'clavija'],
  tomacorriente: ['toma'],
  extension: ['extension', 'extencion'],
  multimetro: ['multimetro', 'tester'],
  tester: ['multimetro', 'tester'],
};

const quitarTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Palabras útiles de la búsqueda, sin tildes y en singular aproximado
 * ("paneles" -> "panel", "baterías" -> "bateria"). Como se busca con "contiene",
 * recortar de más no hace daño ("cables" -> "cabl" sigue encontrando "cable").
 */
export function palabrasClave(consulta: string): string[] {
  return quitarTildes(consulta.toLowerCase())
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    .map((w) => (w.length > 4 && w.endsWith('es') && !w.endsWith('ones') ? w.slice(0, -2) : w))
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
    .slice(0, 6);
}

@Injectable()
export class ProductSearchService {
  constructor(private prisma: PrismaService) {}

  private toChat(p: Row): ChatProduct {
    return {
      id: p.id,
      nombre: p.name,
      categoria: p.category?.name ?? null,
      disponible: p.stock > 0,
      imageUrl: p.imageUrl,
    };
  }

  /**
   * Busca productos activos. Primero exige todas las palabras; si no hay resultados,
   * ordena por cuántas palabras coinciden. Los disponibles van primero.
   */
  async search(consulta: string, opts: { soloDisponibles?: boolean; limite?: number } = {}) {
    const words = palabrasClave(consulta);
    const limite = Math.min(opts.limite ?? 6, 10);
    if (words.length === 0) return [];

    const base: Prisma.ProductWhereInput = { active: true, salePrice: { gt: 0 } };
    if (opts.soloDisponibles) base.stock = { gt: 0 };
    const variantes = (w: string) => SINONIMOS[w] ?? [w];
    const match = (w: string): Prisma.ProductWhereInput => ({
      OR: variantes(w).flatMap((v) => [
        { name: { contains: v, mode: 'insensitive' as const } },
        { brand: { contains: v, mode: 'insensitive' as const } },
        { category: { name: { contains: v, mode: 'insensitive' as const } } },
      ]),
    });

    let rows = await this.prisma.product.findMany({
      where: { ...base, AND: words.map(match) },
      select,
      take: 40,
    });

    if (rows.length === 0 && words.length > 1) {
      const candidates = await this.prisma.product.findMany({
        where: { ...base, OR: words.map(match) },
        select,
        take: 200,
      });
      const score = (p: Row) => {
        const text = quitarTildes(`${p.name} ${p.brand ?? ''} ${p.category?.name ?? ''}`.toLowerCase());
        return words.filter((w) => variantes(w).some((v) => text.includes(v))).length;
      };
      rows = candidates
        .map((p) => ({ p, s: score(p) }))
        .filter((x) => x.s >= Math.min(2, words.length))
        .sort((a, b) => b.s - a.s)
        .map((x) => x.p);
    }

    return rows
      .sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0))
      .slice(0, limite)
      .map((p) => this.toChat(p));
  }

  async detail(id: number): Promise<ChatProductDetail | null> {
    const p = await this.prisma.product.findFirst({ where: { id, active: true }, select });
    if (!p) return null;
    return {
      ...this.toChat(p),
      marca: p.brand,
      garantia: p.warranty,
      descripcion: p.description ?? p.shortDescription,
      especificaciones: p.specs,
    };
  }

  async categories(): Promise<string[]> {
    const cats = await this.prisma.category.findMany({ select: { name: true }, orderBy: { name: 'asc' } });
    return cats.map((c) => c.name);
  }
}
