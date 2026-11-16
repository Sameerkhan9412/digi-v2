import {
  buildCategoryIndex,
  type BulkImportResult,
  type BulkRowResult,
  JOB_NAMES,
  parseBulkRow,
  type ProductImagesImportJob,
  QUEUE_NAMES,
  type RowError,
} from '@digimart/shared';
import { Injectable, Logger } from '@nestjs/common';
import { type AuthUser } from '../auth/auth.types';
import { type PageRequest } from '../common/pagination';
import { AppException } from '../common/errors/app.exception';
import { EntitlementsService } from '../billing/entitlements.service';
import { JobsQueue } from '../queue/jobs.queue';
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
 * Bulk product upload (ADR-0022, ADR-0025). Every row goes through `parseBulkRow` and then
 * through `SellerProductsService`, the same code as adding or editing one product by hand, so
 * plan limits, category rules, ownership and slug generation cannot drift.
 *
 * - A row without an `id` creates a draft. A row with an `id` updates that product (only the
 *   columns that are filled in; never publishes, unpublishes or removes photos).
 * - Photo links are queued for the worker once the row is saved; they arrive a moment later.
 * - Rows are saved one by one: a bad row never blocks a good one, and a failure part-way leaves
 *   earlier rows in place.
 */
@Injectable()
export class SellerBulkService {
  private readonly logger = new Logger(SellerBulkService.name);

  constructor(
    private readonly products: SellerProductsService,
    private readonly companies: SellerCompanyService,
    private readonly entitlements: EntitlementsService,
    private readonly jobs: JobsQueue,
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
    const parsedRows = request.rows.map((raw) => parseBulkRow(raw, index));
    const updateIds = parsedRows.flatMap((parsed) =>
      parsed.ok && parsed.action === 'update' ? [parsed.productId] : [],
    );
    const owned = await this.products.ownedIds(user, [...new Set(updateIds)]);

    const seenNames = new Map<string, number>();
    const seenIds = new Map<string, number>();
    let slots = slotsLeft;
    const rows: BulkRowResult[] = [];

    for (const [position, raw] of request.rows.entries()) {
      const row = position + 1;
      const parsed = parsedRows[position]!;
      const name = nameOf(raw);
      const errors: RowError[] = parsed.ok ? [] : [...parsed.errors];
      const fail = (action: 'create' | 'update' | null, list: RowError[]) =>
        rows.push({ row, name, status: 'error', action, errors: list, productId: null, photos: 0 });

      if (!parsed.ok) {
        const key = name.toLowerCase();
        if (key && !seenNames.has(key)) seenNames.set(key, row);
        fail(null, errors);
        continue;
      }

      if (parsed.action === 'update') {
        const first = seenIds.get(parsed.productId);
        if (first !== undefined) {
          errors.push({ field: 'id', message: `Same product as row ${first}` });
        } else {
          seenIds.set(parsed.productId, row);
        }
        if (!owned.has(parsed.productId)) {
          errors.push({ field: 'id', message: 'This id is not one of your products' });
        }
        if (errors.length > 0) {
          fail('update', errors);
          continue;
        }
        if (request.dryRun) {
          rows.push({
            row,
            name,
            status: 'ok',
            action: 'update',
            errors: [],
            productId: parsed.productId,
            photos: parsed.imageUrls.length,
          });
          continue;
        }
        try {
          if (Object.keys(parsed.input).length > 0) {
            await this.products.update(user, parsed.productId, parsed.input);
          }
        } catch (error) {
          if (!(error instanceof AppException)) throw error;
          fail('update', [{ field: 'row', message: error.message }]);
          continue;
        }
        const queued = await this.queuePhotos(user, companyId, parsed.productId, parsed.imageUrls);
        rows.push({
          row,
          name,
          status: 'updated',
          action: 'update',
          errors: queued.errors,
          productId: parsed.productId,
          photos: queued.count,
        });
        continue;
      }

      const key = name.toLowerCase();
      if (key) {
        const first = seenNames.get(key);
        if (first !== undefined) {
          errors.push({ field: 'name', message: `Same name as row ${first}` });
        } else {
          seenNames.set(key, row);
        }
      }
      if (errors.length > 0) {
        fail('create', errors);
        continue;
      }
      if (slots <= 0) {
        fail('create', [{ field: 'row', message: 'Your plan’s product limit is reached' }]);
        continue;
      }

      if (request.dryRun) {
        slots -= 1;
        rows.push({
          row,
          name,
          status: 'ok',
          action: 'create',
          errors: [],
          productId: null,
          photos: parsed.imageUrls.length,
        });
        continue;
      }
      try {
        const created = await this.products.create(user, parsed.input);
        slots -= 1;
        const queued = await this.queuePhotos(user, companyId, created.id, parsed.imageUrls);
        rows.push({
          row,
          name,
          status: 'created',
          action: 'create',
          errors: queued.errors,
          productId: created.id,
          photos: queued.count,
        });
      } catch (error) {
        if (!(error instanceof AppException)) throw error;
        // A rule the dry run cannot see (a limit reached meanwhile): report it on the row.
        slots = error.getStatus() === 403 ? 0 : slots;
        fail('create', [{ field: 'row', message: error.message }]);
      }
    }

    const created = rows.filter((r) => r.status === 'created').length;
    const updated = rows.filter((r) => r.status === 'updated').length;
    const valid = rows.filter((r) => r.status !== 'error').length;
    return {
      dryRun: request.dryRun,
      total: rows.length,
      valid,
      invalid: rows.length - valid,
      created,
      updated,
      slotsLeft,
      rows,
    };
  }

  /** One page of the seller's products, laid out like the upload so a file can round-trip. */
  exportPage(user: AuthUser, page: PageRequest) {
    return this.products.exportRows(user, page);
  }

  /**
   * Hands the photo links of a saved row to the worker. The product is already saved, so a
   * queue outage must not fail the row: it is reported on the row as a warning instead.
   */
  private async queuePhotos(
    user: AuthUser,
    companyId: string,
    productId: string,
    urls: string[],
  ): Promise<{ count: number; errors: RowError[] }> {
    if (urls.length === 0) return { count: 0, errors: [] };
    const job: ProductImagesImportJob = { productId, companyId, userId: user.id, urls };
    try {
      await this.jobs.enqueue(QUEUE_NAMES.MEDIA, JOB_NAMES.PRODUCT_IMAGES_IMPORT, job);
      return { count: urls.length, errors: [] };
    } catch (error) {
      this.logger.warn({ productId, err: (error as Error).message }, 'Could not queue photos');
      return {
        count: 0,
        errors: [
          {
            field: 'image_urls',
            message: 'Saved, but the photos could not be fetched. Add them on the product page',
          },
        ],
      };
    }
  }
}
