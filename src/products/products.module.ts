import { Module } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';
import { ImageStorageService } from '../common/image-storage.service';

@Module({
  controllers: [ProductsController],
  providers: [ProductsService, ImageStorageService],
})
export class ProductsModule {}
