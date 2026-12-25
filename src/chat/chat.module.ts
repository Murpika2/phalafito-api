import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ProductSearchService } from './product-search.service';
import { CHAT_MODEL } from './chat-model';
import { GeminiChatModel } from './gemini-chat-model';

@Module({
  controllers: [ChatController],
  providers: [ChatService, ProductSearchService, { provide: CHAT_MODEL, useFactory: () => new GeminiChatModel() }],
})
export class ChatModule {}
