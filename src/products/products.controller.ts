import {
  Controller, Get, Post, Body, Patch, Param, Delete, ParseIntPipe,
  UploadedFile, UseInterceptors, BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { BulkPricesDto } from './dto/bulk-prices.dto';
import { Roles } from '../auth/roles.decorator';
import { ImageStorageService } from '../common/image-storage.service';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly imageStorage: ImageStorageService,
  ) {}

  @Roles('ADMIN', 'WAREHOUSE')
  @Post()
  create(@Body() createProductDto: CreateProductDto) {
    return this.productsService.create(createProductDto);
  }

  @Get()
  findAll() {
    return this.productsService.findAll();
  }

  @Get('low-stock')
  findLowStock() {
    return this.productsService.findLowStock();
  }

  @Roles('ADMIN', 'WAREHOUSE')
  @Post('bulk-prices')
  bulkPrices(@Body() dto: BulkPricesDto) {
    return this.productsService.bulkPrices(dto);
  }

  @Roles('ADMIN', 'WAREHOUSE')
  @Get('admin/all')
  findAllAdmin() {
    return this.productsService.findAll(true);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  @Roles('ADMIN', 'WAREHOUSE')
  @Post(':id/image')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 2 * 1024 * 1024 },
      fileFilter: (_req, file, cb) =>
        /^image\/(jpeg|png|webp)$/.test(file.mimetype)
          ? cb(null, true)
          : cb(new BadRequestException('Solo se permiten imágenes JPG, PNG o WEBP'), false),
    }),
  )
  async uploadImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Falta el archivo (campo "file")');
    await this.productsService.findOne(id);
    const imageUrl = await this.imageStorage.save(file);
    return this.productsService.update(id, { imageUrl });
  }

  @Roles('ADMIN', 'WAREHOUSE')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() updateProductDto: UpdateProductDto) {
    return this.productsService.update(id, updateProductDto);
  }

  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.remove(id);
  }
}