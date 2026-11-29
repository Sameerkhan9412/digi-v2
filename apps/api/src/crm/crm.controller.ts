import { Controller, Get, Query } from '@nestjs/common';
import {
  type CrmDashboard,
  type CrmLeadQuery,
  type CrmLeadRow,
  type CrmMe,
  crmDashboardSchema,
  crmLeadQuerySchema,
  crmLeadRowSchema,
  crmMeSchema,
} from '@digimart/shared';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiOkEnvelope, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { type CrmAccess, CrmController, CurrentCrm } from './crm.guard';
import { CrmService } from './crm.service';

@CrmController('crm')
@Controller('admin/crm')
export class CrmApiController {
  constructor(private readonly crm: CrmService) {}

  @Get('me')
  @ApiOperation({
    operationId: 'getCrmMe',
    summary: 'The caller’s CRM role and data scope (ADMIN, SALES_MANAGER, TELECALLER or VIEWER)',
  })
  @ApiOkEnvelope({ name: 'CrmMe', schema: crmMeSchema })
  me(@CurrentCrm() access: CrmAccess): CrmMe {
    return this.crm.me(access);
  }

  @Get('dashboard')
  @ApiOperation({
    operationId: 'getCrmDashboard',
    summary: 'Live CRM statistics, charts and executive performance',
    description:
      'Telecallers see only their own leads; admins, sales managers and viewers see everything. Sales come from Razorpay-verified payments only.',
  })
  @ApiOkEnvelope({ name: 'CrmDashboard', schema: crmDashboardSchema })
  dashboard(@CurrentCrm() access: CrmAccess): Promise<CrmDashboard> {
    return this.crm.dashboard(access);
  }

  @Get('leads')
  @ApiOperation({
    operationId: 'listCrmLeads',
    summary: 'CRM lead table with views, filters, search and sorting',
    description:
      '`view=call_first` returns the Call First queue in priority order with the reason for each lead.',
  })
  @ApiZodQuery(crmLeadQuerySchema)
  @ApiOkEnvelope({ name: 'CrmLeadList', schema: z.array(crmLeadRowSchema) }, { paginated: true })
  async leads(
    @CurrentCrm() access: CrmAccess,
    @Query(new ZodValidationPipe(crmLeadQuerySchema)) query: CrmLeadQuery,
  ): Promise<Envelope<CrmLeadRow[]>> {
    const page = resolvePage(query);
    const result = await this.crm.leads(access, query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }
}
