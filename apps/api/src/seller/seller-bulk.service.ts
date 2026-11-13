import {
  buildCategoryIndex,
  type BulkImportResult,
  type BulkRowResult,
  parseBulkRow,
  type RowError,
} from '@digimart/shared';
import { Injectable } from '@nestjs/common';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { EntitlementsService } from '../billing/entitlements.service';
import { SellerCompanyService } from './seller-company.service';
import { SellerProductsService } from './seller-products.service';

const nameOf = (raw: Record<string, unknown>): string => {
  for (const [key, value] of Object.entries(raw)) {
    if (/^(product[ _]?)?name$|^title$/i.test(key.trim()) && typeof value === 'string') {
      return value.trim().slice(0, 140);
    }
  }
  return '';
};

/**
 * Bulk product upload (ADR-0022). Every row goes through `parseBulkRow` and then through
 * `SellerProductsService.create`, the same code as adding one product by hand, so plan limits,
 * category rules and slug generation cannot drift. Products are created as drafts, one by one:
 * a bad row never blocks a good one, and a failure part-way leaves earlier rows in place.
 */
@Injectable()
export class SellerBulkService {
  constructor(
    private readonly products: SellerProductsService,
    private readonly companies: SellerCompanyService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async import(
    user: AuthUser,
    request: { dryRun: boolean; rows: Record<string, unknown>[] },
  ): Promise<BulkImportResult> {
    const companyId = this.companies.requireCompany(user);
    const [categories, slotsLeft] = await Promise.all([
      this.products.categories(),
      this.entitlements.productSlotsLeft(companyId),
    ]);
    const index = buildCategoryIndex(categories);

    const seen = new Map<string, number>();
    let slots = slotsLeft;
    const rows: BulkRowResult[] = [];

    for (const [position, raw] of request.rows.entries()) {
      const row = position + 1;
      const name = nameOf(raw);
      const parsed = parseBulkRow(raw, index);
      const errors: RowError[] = parsed.ok ? [] : [...parsed.errors];

      const key = name.toLowerCase();
      if (key) {
        const first = seen.get(key);
        if (first !== undefined) {
          errors.push({ field: 'name', message: `Same name as row ${first}` });
        } else {
          seen.set(key, row);
        }
      }

      if (!parsed.ok || errors.length > 0) {
        rows.push({ row, name, status: 'error', errors, productId: null });
        continue;
      }
      if (slots <= 0) {
        rows.push({
          row,
          name,
          status: 'error',
          errors: [{ field: 'row', message: 'Your plan’s product limit is reached' }],
          productId: null,
        });
        continue;
      }

      if (request.dryRun) {
        slots -= 1;
        rows.push({ row, name, status: 'ok', errors: [], productId: null });
        continue;
      }
      try {
        const created = await this.products.create(user, parsed.input);
        slots -= 1;
        rows.push({ row, name, status: 'created', errors: [], productId: created.id });
      } catch (error) {
        if (!(error instanceof AppException)) throw error;
        // A rule the dry run cannot see (a limit reached meanwhile): report it on the row.
        slots = error.getStatus() === 403 ? 0 : slots;
        rows.push({
          row,
          name,
          status: 'error',
          errors: [{ field: 'row', message: error.message }],
          productId: null,
        });
      }
    }

    const created = rows.filter((r) => r.status === 'created').length;
    const valid = rows.filter((r) => r.status !== 'error').length;
    return {
      dryRun: request.dryRun,
      total: rows.length,
      valid,
      invalid: rows.length - valid,
      created,
      slotsLeft,
      rows,
    };
  }
}
