import {
  Controller, Get, Post, Patch, Body, Param, ParseIntPipe, Request, Query, BadRequestException,
} from '@nestjs/common';
import { SalesService } from './sales.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { Roles } from '../auth/roles.decorator';

interface AuthenticatedRequest {
  user: { userId: number; email: string; role: string };
}

@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Roles('ADMIN', 'SELLER')
  @Post()
  create(@Body() dto: CreateSaleDto, @Request() req: AuthenticatedRequest) {
    return this.salesService.create(dto, req.user.userId);
  }

  @Roles('ADMIN', 'SELLER')
  @Get()
  findAll(@Query('from') from?: string, @Query('to') to?: string) {
    const isDay = (v?: string) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (!isDay(from) || !isDay(to)) throw new BadRequestException('Las fechas deben tener formato YYYY-MM-DD');
    return this.salesService.findAll(from, to);
  }

  @Roles('ADMIN', 'SELLER')
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.salesService.findOne(id);
  }

  @Roles('ADMIN')
  @Patch(':id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number, @Request() req: AuthenticatedRequest) {
    return this.salesService.cancel(id, req.user.userId);
  }
}