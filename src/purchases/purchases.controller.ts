import {
  BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query, Request,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { PurchasesService } from './purchases.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';

interface AuthenticatedRequest {
  user: { userId: number; email: string; role: string };
}

const isDay = (v?: string) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);

@Roles('ADMIN', 'WAREHOUSE')
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Post()
  create(@Body() dto: CreatePurchaseDto, @Request() req: AuthenticatedRequest) {
    return this.purchasesService.create(dto, req.user.userId);
  }

  @Get()
  findAll(@Query('from') from?: string, @Query('to') to?: string, @Query('supplierId') supplierId?: string) {
    if (!isDay(from) || !isDay(to)) throw new BadRequestException('Las fechas deben tener formato YYYY-MM-DD');
    return this.purchasesService.findAll(from, to, supplierId ? Number(supplierId) : undefined);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.purchasesService.findOne(id);
  }
}
