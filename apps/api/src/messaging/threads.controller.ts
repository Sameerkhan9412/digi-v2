import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  type Message,
  messageSchema,
  reviewListQuerySchema as pageQuerySchema,
  sendMessageSchema,
  type Thread,
  threadSchema,
  unreadCountSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { MessagingService } from './messaging.service';

const threadListSchema = z.array(threadSchema);
const messageListSchema = z.array(messageSchema);

/** Inbox for buyers and sellers (Phase 1: request/response; real-time chat in Phase 5). */
@ApiTags('messaging')
@ApiBearerAuth('accessToken')
@Controller('threads')
export class ThreadsController {
  constructor(private readonly messaging: MessagingService) {}

  @Get()
  @ApiOperation({
    operationId: 'listThreads',
    summary: 'My conversations',
    description: 'Threads where I am the buyer or my company is the seller, most recent first.',
  })
  @ApiZodQuery(pageQuerySchema)
  @ApiOkEnvelope({ name: 'ThreadList', schema: threadListSchema }, { paginated: true })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(pageQuerySchema)) query: z.output<typeof pageQuerySchema>,
  ): Promise<Envelope<Thread[]>> {
    const page = resolvePage(query);
    const result = await this.messaging.list(user, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('unread-count')
  @ApiOperation({ operationId: 'countUnreadMessages', summary: 'Unread messages (navbar badge)' })
  @ApiOkEnvelope({ name: 'UnreadCount', schema: unreadCountSchema })
  async unread(@CurrentUser() user: AuthUser): Promise<{ unread: number }> {
    return { unread: await this.messaging.unreadCount(user) };
  }

  @Get(':id')
  @ApiOperation({
    operationId: 'getThread',
    summary: 'One conversation (subject, counterpart, status)',
  })
  @ApiOkEnvelope({ name: 'Thread', schema: threadSchema })
  @ApiErrorResponses({ status: 404, description: 'THREAD_NOT_FOUND' })
  one(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Thread> {
    return this.messaging.one(id, user);
  }

  @Get(':id/messages')
  @ApiOperation({
    operationId: 'listMessages',
    summary: 'Messages in a conversation, newest first',
    description: "Opening a page marks the other party's messages as read.",
  })
  @ApiZodQuery(pageQuerySchema)
  @ApiOkEnvelope({ name: 'MessageList', schema: messageListSchema }, { paginated: true })
  @ApiErrorResponses({ status: 404, description: 'THREAD_NOT_FOUND' })
  async messages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) query: z.output<typeof pageQuerySchema>,
  ): Promise<Envelope<Message[]>> {
    const page = resolvePage(query);
    const result = await this.messaging.messages(id, user, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    operationId: 'sendMessage',
    summary: 'Send a message',
    description:
      'Attachments must be your own Cloudinary uploads (POST /media/sign, purpose "attachment").',
  })
  @ApiZodBody('SendMessageInput', sendMessageSchema)
  @ApiOkEnvelope({ name: 'Message', schema: messageSchema }, { status: 201 })
  @ApiErrorResponses(
    { status: 400, description: 'VALIDATION_FAILED' },
    { status: 403, description: 'MEDIA_FORBIDDEN' },
    { status: 404, description: 'THREAD_NOT_FOUND' },
  )
  send(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: z.output<typeof sendMessageSchema>,
  ): Promise<Message> {
    return this.messaging.send(id, user, body);
  }
}
