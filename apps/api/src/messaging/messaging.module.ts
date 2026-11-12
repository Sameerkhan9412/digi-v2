import { Module } from '@nestjs/common';
import { MessagingService } from './messaging.service';
import { ThreadsController } from './threads.controller';

@Module({
  controllers: [ThreadsController],
  providers: [MessagingService],
  exports: [MessagingService],
})
export class MessagingModule {}
