import { Prisma } from '@prisma/client';
import { type ApiEnv } from '../config/env';
import { type PrismaService } from '../prisma/prisma.service';
import { CaddyDomainProvider } from './domain-provider';
import { DomainService, type DomainRow } from './domain.service';
import { type SitesService } from './sites.service';

const env = { SITES_ROOT_DOMAIN: 'digimart360.com', SITES_SERVER_IP: '203.0.113.7' } as ApiEnv;

const row = (over: Partial<DomainRow> = {}): DomainRow => ({
  id: 'c1',
  planTier: 2,
  subdomain: 'acme',
  customDomain: null,
  domainVerifiedAt: null,
  domainToken: null,
  domainRequestedAt: null,
  domainCheckedAt: null,
  domainError: null,
  ...over,
});

function setup(initial = row()) {
  let current = initial;
  const company = {
    findUniqueOrThrow: jest.fn(() => Promise.resolve(current)),
    findFirst: jest.fn((_args: unknown) => Promise.resolve(null)),
    count: jest.fn((_args: unknown) => Promise.resolve(0)),
    update: jest.fn(({ data }: { data: Partial<DomainRow> }) => {
      current = { ...current, ...data };
      return Promise.resolve(current);
    }),
  };
  const sites = { forget: jest.fn(() => Promise.resolve()) };
  const provider = new CaddyDomainProvider(env);
  const check = jest.spyOn(provider, 'check');
  const release = jest.spyOn(provider, 'release');
  const service = new DomainService(
    env,
    { company } as unknown as PrismaService,
    provider,
    sites as unknown as SitesService,
  );
  return { service, company, sites, check, release };
}

describe('DomainService.connect', () => {
  it('stores the domain with a fresh token and shows the records to add', async () => {
    const { service, sites } = setup();
    const updated = await service.connect('c1', 'www.acme.in');
    expect(updated.customDomain).toBe('www.acme.in');
    expect(updated.domainToken).toMatch(/^[0-9a-f]{32}$/);
    expect(updated.domainVerifiedAt).toBeNull();
    expect(sites.forget).toHaveBeenCalled();

    expect(service.status(updated)).toMatchObject({
      domain: 'www.acme.in',
      status: 'PENDING',
      cnameTarget: 'sites.digimart360.com',
      serverIp: '203.0.113.7',
      isApex: false,
      txt: {
        name: '_digimart-verify.www.acme.in',
        value: `digimart-verify=${updated.domainToken}`,
      },
    });
  });

  it('keeps the token when the same domain is entered again', async () => {
    const { service, company } = setup(
      row({ customDomain: 'www.acme.in', domainToken: 'tok', domainRequestedAt: new Date() }),
    );
    await service.connect('c1', 'www.acme.in');
    expect(company.update).not.toHaveBeenCalled();
  });

  it('needs a Gold plan', async () => {
    const { service } = setup(row({ planTier: 1 }));
    await expect(service.connect('c1', 'www.acme.in')).rejects.toMatchObject({
      code: 'DOMAIN_PLAN_REQUIRED',
    });
  });

  it.each(['digimart360.com', 'acme.digimart360.com', 'sites.digimart360.com', 'x.localhost'])(
    'refuses platform domain %s',
    async (domain) => {
      await expect(setup().service.connect('c1', domain)).rejects.toMatchObject({
        code: 'DOMAIN_RESERVED',
      });
    },
  );

  it('refuses a domain, or its www twin, connected to another company', async () => {
    const { service, company } = setup();
    company.findFirst.mockResolvedValueOnce({ id: 'other' } as never);
    await expect(service.connect('c1', 'acme.in')).rejects.toMatchObject({ code: 'DOMAIN_TAKEN' });
    expect(company.findFirst.mock.calls[0]![0]).toMatchObject({
      where: { customDomain: { in: ['acme.in', 'www.acme.in'] } },
    });

    company.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(service.connect('c1', 'acme.in')).rejects.toMatchObject({ code: 'DOMAIN_TAKEN' });
  });

  it('releases the previous domain when it is replaced', async () => {
    const { service, release } = setup(
      row({ customDomain: 'old.acme.in', domainToken: 't', domainRequestedAt: new Date() }),
    );
    const updated = await service.connect('c1', 'www.acme.in');
    expect(release).toHaveBeenCalledWith('old.acme.in');
    expect(updated.domainVerifiedAt).toBeNull();
  });
});

describe('DomainService.verify', () => {
  const pending = () =>
    row({ customDomain: 'www.acme.in', domainToken: 'tok', domainRequestedAt: new Date() });

  it('marks the domain verified once the TXT record is found', async () => {
    const { service, check, sites } = setup(pending());
    check.mockResolvedValue({ verified: true, routed: true, error: null });
    const updated = await service.verify('c1');
    expect(updated.domainVerifiedAt).toBeInstanceOf(Date);
    expect(updated.domainError).toBeNull();
    expect(sites.forget).toHaveBeenCalled();
  });

  it('keeps it pending and says why when the record is missing', async () => {
    const { service, check } = setup(pending());
    check.mockResolvedValue({ verified: false, routed: false, error: 'No TXT record yet.' });
    const updated = await service.verify('c1');
    expect(updated.domainVerifiedAt).toBeNull();
    expect(service.status(updated)).toMatchObject({
      status: 'PENDING',
      error: 'No TXT record yet.',
    });
  });

  it('skips the lookup for a verified domain and needs a connected one', async () => {
    const done = setup({ ...pending(), domainVerifiedAt: new Date() });
    await done.service.verify('c1');
    expect(done.check).not.toHaveBeenCalled();
    await expect(setup().service.verify('c1')).rejects.toMatchObject({
      code: 'DOMAIN_NOT_CONNECTED',
    });
  });
});

describe('DomainService.remove', () => {
  it('clears everything and releases the domain', async () => {
    const { service, release } = setup(
      row({
        customDomain: 'www.acme.in',
        domainToken: 't',
        domainRequestedAt: new Date(),
        domainVerifiedAt: new Date(),
      }),
    );
    const updated = await service.remove('c1');
    expect(updated).toMatchObject({
      customDomain: null,
      domainToken: null,
      domainVerifiedAt: null,
    });
    expect(release).toHaveBeenCalledWith('www.acme.in');
    expect(service.status(updated)).toBeNull();
  });
});

describe('DomainService.certificateAllowed', () => {
  it('allows existing seller subdomains and verified custom domains only', async () => {
    const { service, company } = setup();
    company.count.mockResolvedValue(1);
    expect(await service.certificateAllowed('ACME.digimart360.com')).toBe(true);
    expect(company.count.mock.calls[0]![0]).toEqual({ where: { subdomain: 'acme' } });

    expect(await service.certificateAllowed('www.acme.in')).toBe(true);
    expect(company.count.mock.calls[1]![0]).toMatchObject({
      where: { customDomain: { in: ['www.acme.in', 'acme.in'] }, domainVerifiedAt: { not: null } },
    });
  });

  it('refuses unknown names and junk without asking the database for junk', async () => {
    const { service, company } = setup();
    expect(await service.certificateAllowed('evil.example')).toBe(false);
    company.count.mockClear();
    expect(await service.certificateAllowed('not a host')).toBe(false);
    expect(await service.certificateAllowed('')).toBe(false);
    expect(company.count).not.toHaveBeenCalled();
  });
});
