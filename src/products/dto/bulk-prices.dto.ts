import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsNotEmpty, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class BulkPriceItemDto {
  @IsString()
  @IsNotEmpty()
  sku: string;

  /** Precio de compra (costo) sin IVA */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  purchasePrice?: number;

  /** Precio de venta CON IVA (como en el inventario de la tienda) */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  salePriceWithIva?: number;
}

export class BulkPricesDto {
  @ValidateNested({ each: true })
  @Type(() => BulkPriceItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  items: BulkPriceItemDto[];
}
