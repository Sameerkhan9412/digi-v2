import { type AuthUser } from '../auth/auth.types';
import { type MediaService } from '../media/media.service';
import { type PrismaService } from '../prisma/prisma.service';
import { FlipbooksService } from './flipbooks.service';

const user = { id: 'u1', role: 'SELLER', companyId: 'c1' } as unknown as AuthUser;

const company = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  slug: 'acme',
  name: 'Acme',
  logo: null,
  banner: null,
  about: 'We make things.',
  city: 'Aligarh',
  state: 'Uttar Pradesh',
  status: 'APPROVED',
  isVerified: true,
  planTier: 2,
  planName: 'Export Package',
  ...over,
});

const product = (id: string) => ({
  id,
  slug: `p-${id}`,
  name: `Product ${id}`,
  brand: null,
  priceMin: null,
  priceMax: null,
  priceUnit: null,
  images: [],
});

const page = (id: string, productIds = ['a']) => ({ id, type: 'products' as const, productIds });
const cover = { id: 'cv', type: 'cover' as const, title: 'Acme' };
const input = (pages: unknown[] = [cover]) => ({
  title: 'Acme catalogue',
  pages,
  config: {
    theme: 'ocean',
    coverStyle: 'split',
    pageSound: 'paper',
    music: 'none',
    musicVolume: 0.3,
    musicFile: null,
    welcome: { enabled: true, text: '', language: 'en-IN', audio: null },
  },
});

function setup(
  opts: { company?: ReturnType<typeof company>; owned?: number; stored?: unknown } = {},
) {
  const upsert = jest.fn(() => Promise.resolve({ status: 'DRAFT' }));
  const prisma = {
    company: { findUniqueOrThrow: jest.fn(() => Promise.resolve(opts.company ?? company())) },
    flipbook: {
      findUnique: jest.fn(() => Promise.resolve(opts.stored ?? null)),
      findFirst: jest.fn(() => Promise.resolve(opts.stored ?? null)),
      upsert,
      update: jest.fn(() => Promise.resolve({})),
      updateMany: jest.fn(() => Promise.resolve({})),
    },
    product: {
      count: jest.fn(() => Promise.resolve(opts.owned ?? 1)),
      findMany: jest.fn(() => Promise.resolve([product('a')])),
    },
  };
  const media = { isOwnedUpload: jest.fn(() => true), publicIdFromUrl: jest.fn(() => null) };
  const service = new FlipbooksService(
    prisma as unknown as PrismaService,
    media as unknown as MediaService,
  );
  return { service, prisma, upsert, media };
}

describe('FlipbooksService', () => {
  it('builds a first draft from the catalogue: cover, about, products, contact', async () => {
    const { service } = setup();
    const view = await service.get(user);
    expect(view.exists).toBe(false);
    expect(view.pages.map((p) => p.type)).toEqual(['cover', 'text', 'products', 'contact']);
    expect(view.canPublish).toBe(false); // nothing saved yet
  });

  it('refuses to save on a plan below the Export Package', async () => {
    const { service, upsert } = setup({ company: company({ planTier: 1 }) });
    await expect(service.save(user, input() as never)).rejects.toMatchObject({
      response: { code: 'FLIPBOOK_PLAN_REQUIRED' },
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('refuses product pages that use products from another company', async () => {
    const { service, upsert } = setup({ owned: 0 });
    await expect(service.save(user, input([cover, page('p1')]) as never)).rejects.toMatchObject({
      response: { code: 'VALIDATION_FAILED' },
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('saves a valid draft', async () => {
    const { service, upsert } = setup();
    await service.save(user, input([cover, page('p1')]) as never);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('refuses a welcome recording that is not an upload of the seller', async () => {
    const { service, upsert, media } = setup();
    media.isOwnedUpload.mockReturnValue(false);
    const body = input();
    (body.config as Record<string, unknown>).welcome = {
      enabled: true,
      text: '',
      language: 'en-IN',
      audio: {
        url: 'https://res.cloudinary.com/x/video/upload/v1/other/clip.mp3',
        publicId: 'other/clip',
      },
    };
    await expect(service.save(user, body as never)).rejects.toMatchObject({
      response: { code: 'VALIDATION_FAILED' },
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('blocks publishing when the plan is too low or nothing is saved', async () => {
    const low = setup({ company: company({ planTier: 1 }), stored: { pages: [cover] } });
    await expect(low.service.publish(user)).rejects.toMatchObject({
      response: { code: 'FLIPBOOK_CANNOT_PUBLISH' },
    });
    const empty = setup();
    await expect(empty.service.publish(user)).rejects.toMatchObject({
      response: { code: 'FLIPBOOK_CANNOT_PUBLISH' },
    });
  });

  it('answers 404 for a flipbook that is not published', async () => {
    const { service } = setup();
    await expect(service.getPublic('acme')).rejects.toMatchObject({
      response: { code: 'FLIPBOOK_NOT_FOUND' },
    });
  });

  it('drops product pages whose products are no longer live', async () => {
    const stored = {
      companyId: 'c1',
      title: 'T',
      config: {},
      pages: [cover, page('p1', ['a']), page('p2', ['gone'])],
      company: company(),
    };
    const { service } = setup({ stored });
    const result = await service.getPublic('acme');
    expect(result.pages.map((p) => p.id)).toEqual(['cv', 'p1']);
    expect(result.products).toHaveLength(1);
  });
});
