import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { PrismaService } from '../prisma/prisma.service';

const escapeXml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

/**
 * Mapa del sitio para Google: la tienda y cada producto activo con precio.
 * SITE_URL es la dirección pública de la web (ej. https://phalafito.vercel.app).
 */
@Public()
@Controller()
export class SitemapController {
  constructor(private prisma: PrismaService) {}

  @Get('sitemap.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=3600')
  async sitemap() {
    const site = (process.env.SITE_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
    const products = await this.prisma.product.findMany({
      where: { active: true, salePrice: { gt: 0 } },
      select: { id: true, createdAt: true },
      orderBy: { id: 'asc' },
    });
    const urls = [
      `<url><loc>${escapeXml(site)}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
      ...products.map(
        (p) => `<url><loc>${escapeXml(`${site}/producto/${p.id}`)}</loc><lastmod>${p.createdAt.toISOString().slice(0, 10)}</lastmod></url>`,
      ),
    ];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  }
}
