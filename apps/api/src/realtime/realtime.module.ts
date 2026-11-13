import { Global, Module } from '@nestjs/common';
import { RealtimeController } from './realtime.controller';
import { RealtimeService } from './realtime.service';
import { TicketService } from './ticket.service';

/** Emitter and tickets for live updates (ADR-0021). Global: any module may push an event. */
@Global()
@Module({
  controllers: [RealtimeController],
  providers: [RealtimeService, TicketService],
  exports: [RealtimeService, TicketService],
})
export class RealtimeModule {}
