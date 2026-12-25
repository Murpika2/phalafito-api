import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsPositive, IsString, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class PurchaseItemInputDto {
  @IsInt()
  productId: number;

  @IsInt()
  @IsPositive()
  quantity: number;

  /** Costo unitario sin IVA, en pesos */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitCost: number;
}

export class CreatePurchaseDto {
  @IsInt()
  @IsOptional()
  supplierId?: number;

  @IsString()
  @MaxLength(60)
  @IsOptional()
  invoiceNumber?: string;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  notes?: string;

  /** true (por defecto): el costo de la compra pasa a ser el precio de compra del producto */
  @IsBoolean()
  @IsOptional()
  updateCost?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemInputDto)
  items: PurchaseItemInputDto[];
}
