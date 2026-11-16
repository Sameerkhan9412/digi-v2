import { JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { type EntitlementsService } from '../billing/entitlements.service';
import { AppException } from '../common/errors/app.exception';
import { type AuthUser } from '../auth/auth.types';
import { SellerBulkService } from './seller-bulk.service';
import { type SellerCompanyService } from './seller-company.service';
import { type SellerProductsService } from './seller-products.service';

const user: AuthUser = { id: 'u1', role: 'SELLER', companyId: 'co1' };
const category = { id: 'c1', name: 'HDPE Granules', slug: 'hdpe', parent: { name: 'Plastics' } };

const OWN = 'cmwivqiyb006lthak1lczzr18';
const OTHER = 'cmwivqiyo0076thakt7jd3g09';

function setup(slots = 10) {
  const create = jest.fn((_user: AuthUser, input: { name: string }) =>
    Promise.resolve({ id: `p-${input.name}` }),
  );
  const update = jest.fn((_user: AuthUser, id: string) => Promise.resolve({ id }));
  const enqueue = jest.fn().mockResolvedValue(undefined);
  const ownedIds = jest.fn((_user: AuthUser, ids: string[]) =>
    Promise.resolve(new Set(ids.filter((id) => id === OWN))),
  );
  const exportRows = jest.fn().mockResolvedValue({ rows: [], total: 0 });
  const service = new SellerBulkService(
    {
      categories: () => Promise.resolve([category]),
      create,
      update,
      ownedIds,
      exportRows,
    } as unknown as SellerProductsService,
    { requireCompany: () => 'co1' } as unknown as SellerCompanyService,
    { productSlotsLeft: () => Promise.resolve(slots) } as unknown as EntitlementsService,
    { enqueue },
  );
  return { service, create, update, enqueue, ownedIds, exportRows };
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
    expect(result).toMatchObject({
      total: 3,
      valid: 1,
      invalid: 2,
      created: 0,
      updated: 0,
      slotsLeft: 10,
    });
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

  describe('photo links', () => {
    const photos = 'https://cdn.example.com/1.jpg | https://cdn.example.com/2.jpg';

    it('queues the links for the worker once the product is created, not in a dry run', async () => {
      const dry = setup();
      const preview = await dry.service.import(user, {
        dryRun: true,
        rows: [row('Natural Granules', { image_urls: photos })],
      });
      expect(dry.enqueue).not.toHaveBeenCalled();
      expect(preview.rows[0]).toMatchObject({ status: 'ok', action: 'create', photos: 2 });

      const { service, enqueue } = setup();
      const result = await service.import(user, {
        dryRun: false,
        rows: [row('Natural Granules', { image_urls: photos })],
      });
      expect(enqueue).toHaveBeenCalledWith(QUEUE_NAMES.MEDIA, JOB_NAMES.PRODUCT_IMAGES_IMPORT, {
        productId: 'p-Natural Granules',
        companyId: 'co1',
        userId: 'u1',
        urls: ['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg'],
      });
      expect(result.rows[0]).toMatchObject({ status: 'created', photos: 2, errors: [] });
    });

    it('rejects a bad link on its row and creates nothing for it', async () => {
      const { service, create, enqueue } = setup();
      const result = await service.import(user, {
        dryRun: false,
        rows: [row('Natural Granules', { image_urls: 'http://cdn.example.com/1.jpg' })],
      });
      expect(result.rows[0]).toMatchObject({ status: 'error', errors: [{ field: 'image_urls' }] });
      expect(create).not.toHaveBeenCalled();
      expect(enqueue).not.toHaveBeenCalled();
    });

    it('keeps the saved product and warns on the row when the queue is down', async () => {
      const { service, enqueue } = setup();
      enqueue.mockRejectedValueOnce(new Error('redis down'));
      const result = await service.import(user, {
        dryRun: false,
        rows: [row('Natural Granules', { image_urls: photos })],
      });
      expect(result.created).toBe(1);
      expect(result.rows[0]).toMatchObject({
        status: 'created',
        photos: 0,
        errors: [{ field: 'image_urls' }],
      });
    });
  });

  describe('updates', () => {
    it('changes only the filled-in columns of a product the seller owns', async () => {
      const { service, update, create } = setup();
      const result = await service.import(user, {
        dryRun: false,
        rows: [{ id: OWN, price_min: '640', brand: 'Malabar' }],
      });
      expect(create).not.toHaveBeenCalled();
      expect(update).toHaveBeenCalledWith(user, OWN, { priceMin: 640, brand: 'Malabar' });
      expect(result).toMatchObject({ created: 0, updated: 1, valid: 1, invalid: 0 });
      expect(result.rows[0]).toMatchObject({ status: 'updated', action: 'update', productId: OWN });
    });

    it('a dry run reports the update and changes nothing', async () => {
      const { service, update } = setup();
      const result = await service.import(user, {
        dryRun: true,
        rows: [{ id: OWN, brand: 'Malabar' }],
      });
      expect(update).not.toHaveBeenCalled();
      expect(result.rows[0]).toMatchObject({ status: 'ok', action: 'update', productId: OWN });
    });

    it('refuses an id that is not the sellers own, and the same id twice', async () => {
      const { service, update } = setup();
      const result = await service.import(user, {
        dryRun: false,
        rows: [
          { id: OTHER, brand: 'Stolen' },
          { id: OWN, brand: 'One' },
          { id: OWN, brand: 'Two' },
        ],
      });
      expect(update).toHaveBeenCalledTimes(1);
      expect(result.rows[0]).toMatchObject({
        status: 'error',
        errors: [{ field: 'id', message: 'This id is not one of your products' }],
      });
      expect(result.rows[1]?.status).toBe('updated');
      expect(result.rows[2]).toMatchObject({
        status: 'error',
        errors: [{ field: 'id', message: 'Same product as row 2' }],
      });
    });

    it('does not use a plan slot, and mixes with new products in one file', async () => {
      const { service, create, update } = setup(0);
      const result = await service.import(user, {
        dryRun: false,
        rows: [{ id: OWN, brand: 'Malabar' }, row('Brand New Product')],
      });
      expect(update).toHaveBeenCalledTimes(1);
      expect(create).not.toHaveBeenCalled();
      expect(result.rows.map((r) => r.status)).toEqual(['updated', 'error']);
      expect(result.rows[1]?.errors[0]?.message).toContain('limit');
    });

    it('queues photos for a product that only gets new photos, without an update call', async () => {
      const { service, update, enqueue } = setup();
      const result = await service.import(user, {
        dryRun: false,
        rows: [{ id: OWN, image_urls: 'https://cdn.example.com/1.jpg' }],
      });
      expect(update).not.toHaveBeenCalled();
      expect(enqueue).toHaveBeenCalledTimes(1);
      expect(result.rows[0]).toMatchObject({ status: 'updated', photos: 1 });
    });

    it('reports a rule the product form enforces on that row', async () => {
      const { service, update } = setup();
      update.mockRejectedValueOnce(
        new AppException(
          'VALIDATION_FAILED',
          'Maximum price must be at least the minimum price',
          400,
        ),
      );
      const result = await service.import(user, {
        dryRun: false,
        rows: [{ id: OWN, price_max: '1' }],
      });
      expect(result.rows[0]).toMatchObject({
        status: 'error',
        errors: [{ message: 'Maximum price must be at least the minimum price' }],
      });
    });
  });

  it('exports through the products service', async () => {
    const { service, exportRows } = setup();
    const page = { offset: 0, limit: 50, page: 1 };
    await service.exportPage(user, page);
    expect(exportRows).toHaveBeenCalledWith(user, page);
  });
});
