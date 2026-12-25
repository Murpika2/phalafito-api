import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsOptional, IsPositive, ValidateNested, ArrayMinSize } from 'class-validator';
import { TAX_RATES } from '../tax';

export const PAYMENT_METHODS = ['EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'ADDI', 'SISTECREDITO'] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number];

export class SaleItemInputDto {
  @IsInt()
  productId: number;

  @IsInt()
  @IsPositive()
  quantity: number;

  /** IVA de esta venta en %: 19 o 0. Si no se envía, se usa el del producto */
  @IsIn([...TAX_RATES])
  @IsOptional()
  taxRate?: number;
}

export class CreateSaleDto {
  @IsInt()
  @IsOptional()
  customerId?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SaleItemInputDto)
  items: SaleItemInputDto[];

  /** Forma de pago; por defecto efectivo */
  @IsIn([...PAYMENT_METHODS])
  @IsOptional()
  paymentMethod?: PaymentMethodValue;
}