import { Controller, Get, Post, Body, Patch, Param, Delete, ParseIntPipe, Query } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { Roles } from '../auth/roles.decorator';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Roles('ADMIN', 'SELLER')
  @Post()
  create(@Body() dto: CreateCustomerDto) {
    return this.customersService.create(dto);
  }

  @Roles('ADMIN', 'SELLER')
  @Get()
  findAll(@Query('all') all?: string) {
    // ?all=true incluye los inactivos (para poder reactivarlos)
    return this.customersService.findAll(all === 'true');
  }

  @Roles('ADMIN', 'SELLER')
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.findOne(id);
  }

  @Roles('ADMIN', 'SELLER')
  @Get(':id/sales')
  findSales(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.findSales(id);
  }

  @Roles('ADMIN', 'SELLER')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCustomerDto) {
    return this.customersService.update(id, dto);
  }

  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.remove(id);
  }
}