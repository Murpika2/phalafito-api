import { BadRequestException, Body, Controller, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { ChatService } from './chat.service';
import { ChatRequestDto } from './dto/chat-request.dto';

@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  // Público (lo usan los clientes de la tienda), con límite para cuidar la cuota gratuita de Gemini
  @Public()
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Post()
  reply(@Body() body: ChatRequestDto) {
    if (body.messages[body.messages.length - 1].role !== 'user') {
      throw new BadRequestException('El último mensaje debe ser del cliente');
    }
    return this.chatService.reply(body.messages);
  }
}
