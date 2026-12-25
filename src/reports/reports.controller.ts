import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { Roles } from '../auth/roles.decorator';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Roles('ADMIN')
  @Get('summary')
  summary() {
    return this.reportsService.summary();
  }

  @Roles('ADMIN')
  @Get('sales')
  sales(@Query('from') from?: string, @Query('to') to?: string) {
    const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (!isDay(from) || !isDay(to)) throw new BadRequestException('Indica from y to con formato YYYY-MM-DD');
    if (from! > to!) throw new BadRequestException('La fecha inicial debe ser anterior a la final');
    return this.reportsService.sales(from!, to!);
  }
}
