import { IsEnum, IsInt, Min, IsOptional, IsString } from 'class-validator';

export enum MovementType {
  IN = 'IN',
  OUT = 'OUT',
  ADJUSTMENT = 'ADJUSTMENT',
}

export class CreateInventoryMovementDto {
  @IsEnum(MovementType)
  type: MovementType;

  @IsInt()
  productId: number;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsString()
  @IsOptional()
  reason?: string;

  @IsInt()
  @IsOptional()
  supplierId?: number;
}