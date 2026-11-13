import { type EntitlementsService } from '../billing/entitlements.service';
import { AppException } from '../common/errors/app.exception';
import { type AuthUser } from '../auth/auth.types';
import { SellerBulkService } from './seller-bulk.service';
import { type SellerCompanyService } from './seller-company.service';
import { type SellerProductsService } from './seller-products.service';

const user: AuthUser = { id: 'u1', role: 'SELLER', companyId: 'co1' };
const category = { id: 'c1', name: 'HDPE Granules', slug: 'hdpe', parent: { name: 'Plastics' } };

function setup(slots = 10) {
  const create = jest.fn((_user: AuthUser, input: { name: string }) =>
    Promise.resolve({ id: `p-${input.name}` }),
  );
  const service = new SellerBulkService(
    { categories: () => Promise.resolve([category]), create } as unknown as SellerProductsService,
    { requireCompany: () => 'co1' } as unknown as SellerCompanyService,
    { productSlotsLeft: () => Promise.resolve(slots) } as unknown as EntitlementsService,
  );
  return { service, create };
}

const row = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  category: 'HDPE Granules',
  ...extra,
});

describe('SellerBulkService', () => {
  it('a dry run reports every row and creates nothing', async () => {
    const { service, create } = setup();
    const result = await service.import(user, {
      dryRun: true,
      rows: [row('Natural Granules'), row('x'), row('Black Granules', { category: 'Nope' })],
    });
    expect(create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ total: 3, valid: 1, invalid: 2, created: 0, slotsLeft: 10 });
    expect(result.rows.map((r) => r.status)).toEqual(['ok', 'error', 'error']);
    expect(result.rows[2]?.errors[0]?.field).toBe('category');
  });

  it('creates the valid rows as drafts and skips the rest', async () => {
    const { service, create } = setup();
    const result = await service.import(user, {
      dryRun: false,
      rows: [row('Natural Granules'), row('x'), row('Black Granules')],
    });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0]?.[1]).toMatchObject({ publish: false, categoryId: 'c1' });
    expect(result.created).toBe(2);
    expect(result.rows[0]?.productId).toBe('p-Natural Granules');
    expect(result.rows[1]?.productId).toBeNull();
  });

  it('flags a repeated name inside the file', async () => {
    const { service } = setup();
    const result = await service.import(user, {
      dryRun: true,
      rows: [row('Natural Granules'), row('natural granules')],
    });
    expect(result.rows[1]?.errors).toEqual([{ field: 'name', message: 'Same name as row 1' }]);
  });

  it('stops at the plan limit, in a dry run and for real', async () => {
    const dry = await setup(1).service.import(user, {
      dryRun: true,
      rows: [row('First Product'), row('Second Product')],
    });
    expect(dry.rows.map((r) => r.status)).toEqual(['ok', 'error']);

    const { service, create } = setup(1);
    const real = await service.import(user, {
      dryRun: false,
      rows: [row('First Product'), row('Second Product')],
    });
    expect(real.created).toBe(1);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('reports a rule the dry run could not see on that row and stops creating after a 403', async () => {
    const { service, create } = setup();
    create.mockRejectedValueOnce(
      new AppException('PRODUCT_LIMIT_REACHED', 'Your Free plan allows 25 products.', 403),
    );
    const result = await service.import(user, {
      dryRun: false,
      rows: [row('First Product'), row('Second Product')],
    });
    expect(result.rows[0]).toMatchObject({
      status: 'error',
      errors: [{ message: 'Your Free plan allows 25 products.' }],
    });
    expect(result.rows[1]?.status).toBe('error');
    expect(create).toHaveBeenCalledTimes(1);
  });
});
