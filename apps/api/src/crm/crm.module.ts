import { Module } from '@nestjs/common';
import { CrmApiController } from './crm.controller';
import { CrmWorkController } from './crm-work.controller';
import { CrmWorkService } from './crm-work.service';
import { CrmGuard } from './crm.guard';
import { CrmService } from './crm.service';

/** Smart TeleCRM API (ADR-0028). Reads CRM tables the worker fills; never writes marketplace data. */
@Module({
  controllers: [CrmApiController, CrmWorkController],
  providers: [CrmGuard, CrmService, CrmWorkService],
})
export class CrmModule {}
