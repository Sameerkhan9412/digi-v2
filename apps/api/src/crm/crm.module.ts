import { Module } from '@nestjs/common';
import { CrmApiController } from './crm.controller';
import { CrmGuard } from './crm.guard';
import { CrmService } from './crm.service';

/** Smart TeleCRM API (ADR-0028). Reads CRM tables the worker fills; never writes marketplace data. */
@Module({
  controllers: [CrmApiController],
  providers: [CrmGuard, CrmService],
})
export class CrmModule {}
