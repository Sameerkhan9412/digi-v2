import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChatGateway } from './chat.gateway';
import { MessagingService } from './messaging.service';
import { ThreadsController } from './threads.controller';

@Module({
  imports: [AuthModule],
  controllers: [ThreadsController],
  providers: [MessagingService, ChatGateway],
  exports: [MessagingService],
})
export class MessagingModule {}
