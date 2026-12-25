import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { SitemapController } from './sitemap.controller';

@Module({
  controllers: [CatalogController, SitemapController],
  providers: [CatalogService]
})
export class CatalogModule {}
