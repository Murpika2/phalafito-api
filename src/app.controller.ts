import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { AppService } from './app.service';
import { Public } from './auth/public.decorator';

@Public()
@SkipThrottle()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  root() {
    return { name: 'Phalafito API', docs: '/docs', health: '/health' };
  }

  @Get('health')
  health() {
    return this.appService.health();
  }
}
