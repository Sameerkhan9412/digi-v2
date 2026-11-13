import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { type RealtimeTicket, realtimeTicketSchema } from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope } from '../common/zod/zod-openapi';
import { TicketService } from './ticket.service';

@ApiTags('realtime')
@ApiBearerAuth('accessToken')
@Controller('realtime')
export class RealtimeController {
  constructor(private readonly tickets: TicketService) {}

  @Post('ticket')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'createRealtimeTicket',
    summary: 'Ticket for the live-updates socket',
    description:
      'Returns a single-use ticket (valid for one minute) to send as `auth.ticket` when opening ' +
      'the Socket.io connection at `/api/v1/realtime`. Native apps may instead send their access ' +
      'token as `auth.token`. Events are described in ADR-0021.',
  })
  @ApiOkEnvelope({ name: 'RealtimeTicket', schema: realtimeTicketSchema })
  @ApiErrorResponses(
    { status: 401, description: 'Not signed in.' },
    { status: 503, description: 'Live updates are unavailable (Redis).' },
  )
  create(@CurrentUser() user: AuthUser): Promise<RealtimeTicket> {
    return this.tickets.issue(user);
  }
}
