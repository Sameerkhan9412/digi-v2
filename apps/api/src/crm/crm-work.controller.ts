import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AddNoteInput,
  type AddTeamMemberInput,
  addNoteSchema,
  addTeamMemberSchema,
  type AssignLeadInput,
  assignLeadSchema,
  type AutoAssignInput,
  type BulkAssignInput,
  bulkAssignResultSchema,
  bulkAssignSchema,
  addTeamMemberResultSchema,
  autoAssignResultSchema,
  autoAssignSchema,
  type ChangeStatusInput,
  changeStatusSchema,
  type CompleteFollowUpInput,
  completeFollowUpSchema,
  type CrmCall,
  type CrmCallQuery,
  type CrmCallRow,
  crmCallQuerySchema,
  crmCallRowSchema,
  crmCallSchema,
  type CrmFollowUpQuery,
  type CrmFollowUpRow,
  crmFollowUpQuerySchema,
  crmFollowUpRowSchema,
  type CrmLeadDetail,
  crmLeadDetailSchema,
  crmNoteSchema,
  type CrmTeamMember,
  crmTeamMemberSchema,
  type LogCallInput,
  logCallSchema,
  type ScheduleFollowUpInput,
  scheduleFollowUpSchema,
  type UpdateTeamMemberInput,
  updateTeamMemberSchema,
} from '@digimart/shared';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { type CrmAccess, CrmController, CurrentCrm } from './crm.guard';
import { CrmWorkService } from './crm-work.service';

const okSchema = z.object({ ok: z.literal(true) });
const notFound = { status: 404, description: 'NOT_FOUND (or not one of your leads)' };

/** Customer profile, calls, follow-ups, assignment and team (ADR-0029). */
@CrmController('crm')
@Controller('admin/crm')
export class CrmWorkController {
  constructor(private readonly work: CrmWorkService) {}

  @Get('leads/:id')
  @ApiOperation({
    operationId: 'getCrmLead',
    summary: 'Customer 360: profile, activity timeline, score reasons, calls, notes and follow-ups',
    description:
      'Built from the live portal data. Private message contents, passwords, OTPs and payment credentials are never included. Telecallers can only open their own leads.',
  })
  @ApiOkEnvelope({ name: 'CrmLeadDetail', schema: crmLeadDetailSchema })
  @ApiErrorResponses(notFound)
  detail(@CurrentCrm() access: CrmAccess, @Param('id') id: string): Promise<CrmLeadDetail> {
    return this.work.detail(access, id);
  }

  @Post('leads/:id/calls')
  @ApiOperation({
    operationId: 'logCrmCall',
    summary: 'Record a call and its outcome',
    description:
      'Updates the lead: first contact, status, follow-ups and do-not-contact. Duration is only stored when the caller enters it.',
  })
  @ApiZodBody('LogCrmCallInput', logCallSchema)
  @ApiOkEnvelope({ name: 'CrmCall', schema: crmCallSchema })
  @ApiErrorResponses(notFound, {
    status: 409,
    description: 'CONFLICT (customer is do-not-contact)',
  })
  logCall(
    @CurrentCrm() access: CrmAccess,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(logCallSchema)) body: LogCallInput,
  ): Promise<CrmCall> {
    return this.work.logCall(access, id, body);
  }

  @Post('leads/:id/notes')
  @ApiOperation({ operationId: 'addCrmNote', summary: 'Add an internal note to a lead' })
  @ApiZodBody('AddCrmNoteInput', addNoteSchema)
  @ApiOkEnvelope({ name: 'CrmNote', schema: crmNoteSchema })
  @ApiErrorResponses(notFound)
  addNote(
    @CurrentCrm() access: CrmAccess,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addNoteSchema)) body: AddNoteInput,
  ) {
    return this.work.addNote(access, id, body);
  }

  @Patch('leads/:id/status')
  @ApiOperation({ operationId: 'changeCrmLeadStatus', summary: 'Change a lead’s status' })
  @ApiZodBody('ChangeCrmStatusInput', changeStatusSchema)
  @ApiOkEnvelope({ name: 'CrmOk', schema: okSchema })
  @ApiErrorResponses(notFound)
  status(
    @CurrentCrm() access: CrmAccess,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(changeStatusSchema)) body: ChangeStatusInput,
  ) {
    return this.work.changeStatus(access, id, body);
  }

  @Post('leads/:id/assign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'assignCrmLead',
    summary: 'Assign or reassign a lead (admins and sales managers)',
  })
  @ApiZodBody('AssignCrmLeadInput', assignLeadSchema)
  @ApiOkEnvelope({ name: 'CrmOk', schema: okSchema })
  @ApiErrorResponses(notFound, { status: 400, description: 'BAD_REQUEST (not a telecaller)' })
  assign(
    @CurrentCrm() access: CrmAccess,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignLeadSchema)) body: AssignLeadInput,
  ) {
    return this.work.assign(access, id, body);
  }

  @Post('assignments/auto')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'autoAssignCrmLeads',
    summary: 'Hand every unassigned lead to the available telecallers',
    description:
      'WORKLOAD gives each lead to the telecaller with the fewest open leads; ROUND_ROBIN to the one who has waited longest.',
  })
  @ApiZodBody('AutoAssignCrmInput', autoAssignSchema)
  @ApiOkEnvelope({ name: 'CrmAutoAssignResult', schema: autoAssignResultSchema })
  autoAssign(
    @CurrentCrm() access: CrmAccess,
    @Body(new ZodValidationPipe(autoAssignSchema)) body: AutoAssignInput,
  ) {
    return this.work.autoAssign(access, body);
  }

  @Post('assignments/bulk')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'bulkAssignCrmLeads',
    summary: 'Give a batch of leads, with their calling history, to one employee',
    description:
      'Send `leadIds` (the leads picked in the table, up to 200) or a `filter` (every lead in a view, up to 500). Closed and do-not-contact leads and leads the employee already has are skipped. Admins and sales managers only.',
  })
  @ApiZodBody('BulkAssignCrmInput', bulkAssignSchema)
  @ApiOkEnvelope({ name: 'CrmBulkAssignResult', schema: bulkAssignResultSchema })
  @ApiErrorResponses({ status: 400, description: 'BAD_REQUEST (not a telecaller or manager)' })
  bulkAssign(
    @CurrentCrm() access: CrmAccess,
    @Body(new ZodValidationPipe(bulkAssignSchema)) body: BulkAssignInput,
  ) {
    return this.work.bulkAssign(access, body);
  }

  @Post('leads/:id/follow-ups')
  @ApiOperation({ operationId: 'scheduleCrmFollowUp', summary: 'Schedule a follow-up or callback' })
  @ApiZodBody('ScheduleCrmFollowUpInput', scheduleFollowUpSchema)
  @ApiOkEnvelope({ name: 'CrmOk', schema: okSchema })
  @ApiErrorResponses(notFound)
  schedule(
    @CurrentCrm() access: CrmAccess,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(scheduleFollowUpSchema)) body: ScheduleFollowUpInput,
  ) {
    return this.work.scheduleFollowUp(access, id, body);
  }

  @Patch('follow-ups/:id')
  @ApiOperation({
    operationId: 'completeCrmFollowUp',
    summary: 'Mark a follow-up done or cancelled',
  })
  @ApiZodBody('CompleteCrmFollowUpInput', completeFollowUpSchema)
  @ApiOkEnvelope({ name: 'CrmOk', schema: okSchema })
  @ApiErrorResponses(notFound)
  complete(
    @CurrentCrm() access: CrmAccess,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(completeFollowUpSchema)) body: CompleteFollowUpInput,
  ) {
    return this.work.completeFollowUp(access, id, body);
  }

  @Get('follow-ups')
  @ApiOperation({
    operationId: 'listCrmFollowUps',
    summary: 'Open follow-ups: today, upcoming, overdue or callbacks',
  })
  @ApiZodQuery(crmFollowUpQuerySchema)
  @ApiOkEnvelope(
    { name: 'CrmFollowUpList', schema: z.array(crmFollowUpRowSchema) },
    { paginated: true },
  )
  async followUps(
    @CurrentCrm() access: CrmAccess,
    @Query(new ZodValidationPipe(crmFollowUpQuerySchema)) query: CrmFollowUpQuery,
  ): Promise<Envelope<CrmFollowUpRow[]>> {
    const page = resolvePage(query);
    const result = await this.work.followUps(access, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('calls')
  @ApiOperation({
    operationId: 'listCrmCalls',
    summary: 'Calling history (telecallers see their own calls)',
  })
  @ApiZodQuery(crmCallQuerySchema)
  @ApiOkEnvelope({ name: 'CrmCallList', schema: z.array(crmCallRowSchema) }, { paginated: true })
  async calls(
    @CurrentCrm() access: CrmAccess,
    @Query(new ZodValidationPipe(crmCallQuerySchema)) query: CrmCallQuery,
  ): Promise<Envelope<CrmCallRow[]>> {
    const page = resolvePage(query);
    const result = await this.work.calls(access, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Get('team')
  @ApiOperation({
    operationId: 'listCrmTeam',
    summary: 'CRM team with workload and today’s calls (not for telecallers)',
  })
  @ApiOkEnvelope({ name: 'CrmTeamList', schema: z.array(crmTeamMemberSchema) })
  team(@CurrentCrm() access: CrmAccess): Promise<CrmTeamMember[]> {
    return this.work.team(access);
  }

  @Post('team')
  @ApiOperation({
    operationId: 'addCrmTeamMember',
    summary: 'Add an employee to the CRM team (admins only)',
    description:
      'Uses the person\x27s Digimart 360 account, or creates one when `name` is given. They get an email telling them to sign in with a one-time code.',
  })
  @ApiZodBody('AddCrmTeamMemberInput', addTeamMemberSchema)
  @ApiOkEnvelope({ name: 'CrmAddTeamMemberResult', schema: addTeamMemberResultSchema })
  @ApiErrorResponses(
    { status: 400, description: 'BAD_REQUEST (name needed to create a new account)' },
    { status: 409, description: 'CONFLICT (already on the team, or an admin)' },
  )
  addMember(
    @CurrentCrm() access: CrmAccess,
    @Body(new ZodValidationPipe(addTeamMemberSchema)) body: AddTeamMemberInput,
  ) {
    return this.work.addMember(access, body);
  }

  @Patch('team/:userId')
  @ApiOperation({
    operationId: 'updateCrmTeamMember',
    summary: 'Change a team member’s role, availability or targets (admins only)',
  })
  @ApiZodBody('UpdateCrmTeamMemberInput', updateTeamMemberSchema)
  @ApiOkEnvelope({ name: 'CrmOk', schema: okSchema })
  @ApiErrorResponses({ status: 404, description: 'NOT_FOUND' })
  updateMember(
    @CurrentCrm() access: CrmAccess,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(updateTeamMemberSchema)) body: UpdateTeamMemberInput,
  ) {
    return this.work.updateMember(access, userId, body);
  }
}
