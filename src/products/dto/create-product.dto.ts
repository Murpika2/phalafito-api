import { TAX_RATES } from '../../sales/tax';
import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsInt,
  IsIn,
  IsObject,
  Min,
  MaxLength,
} from 'class-validator';

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  sku: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @MaxLength(200)
  @IsOptional()
  shortDescription?: string;

  @IsString()
  @MaxLength(100)
  @IsOptional()
  brand?: string;

  @IsString()
  @MaxLength(100)
  @IsOptional()
  warranty?: string;

  @IsObject()
  @IsOptional()
  specs?: Record<string, any>;

  @IsString()
  @MaxLength(500)
  @IsOptional()
  imageUrl?: string;

  @IsInt()
  @IsOptional()
  categoryId?: number;

  @IsNumber()
  @Min(0)
  purchasePrice: number;

  @IsNumber()
  @Min(0)
  salePrice: number;

  /** IVA del producto en %: 19 (con IVA) o 0 (sin IVA) */
  @IsIn([...TAX_RATES])
  @IsOptional()
  taxRate?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  stock?: number;

  @IsInt()
  @Min(0)
  @IsOptional()
  minStock?: number;
}