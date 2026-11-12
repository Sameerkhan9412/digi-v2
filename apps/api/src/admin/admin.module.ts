import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CmsModule } from '../cms/cms.module';
import { AdminGuard } from './admin.guard';
import { AdminBillingController } from './admin-billing';
import { AdminCategoriesController, AdminCategoriesService } from './admin-categories';
import { AdminCmsService, AdminHomepageController, AdminPagesController } from './admin-cms';
import { AdminCompaniesController, AdminCompaniesService } from './admin-companies';
import { AdminDashboardController, AdminDashboardService } from './admin-dashboard.controller';
import { AdminLeadsController, AdminLeadsService } from './admin-leads';
import { AdminProductsController, AdminProductsService } from './admin-products';
import { AdminUsersController, AdminUsersService } from './admin-users';
import { AuditService } from './audit.service';

/**
 * Back office (ADR-0012): moderation, catalogue structure, homepage content and users.
 * Every route is ADMIN-only (token role + live database check) and every write is audited.
 */
@Module({
  imports: [AuthModule, BillingModule, CatalogModule, CmsModule],
  controllers: [
    AdminDashboardController,
    AdminCompaniesController,
    AdminProductsController,
    AdminCategoriesController,
    AdminHomepageController,
    AdminPagesController,
    AdminLeadsController,
    AdminUsersController,
    AdminBillingController,
  ],
  providers: [
    AdminGuard,
    AuditService,
    AdminDashboardService,
    AdminCompaniesService,
    AdminProductsService,
    AdminCategoriesService,
    AdminCmsService,
    AdminLeadsService,
    AdminUsersService,
  ],
})
export class AdminModule {}
