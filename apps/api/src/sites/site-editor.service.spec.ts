import { Prisma } from '@prisma/client';
import { type ApiEnv } from '../config/env';
import { type PrismaService } from '../prisma/prisma.service';
import { SiteEditorService } from './site-editor.service';
import { type DomainService } from './domain.service';
import { type SitesService } from './sites.service';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  slug: 'acme-industries',
  name: 'Acme Industries',
  status: 'APPROVED',
  planTier: 2,
  planName: 'Gold',
  siteStatus: 'DRAFT',
  subdomain: 'acme',
  customDomain: null,
  domainVerifiedAt: null,
  themeId: 'classic-industrial',
  themeVersion: 'v1',
  themeConfig: { tagline: 'Since 1987', gaId: 'G-ABCD1234' },
  ...over,
});

function setup(initial = row()) {
  let current = initial;
  const update = jest.fn(({ data }: { data: Record<string, unknown> }) => {
    current = { ...current, ...data };
    return Promise.resolve(current);
  });
  const prisma = {
    company: { findUniqueOrThrow: jest.fn(() => Promise.resolve(current)), update },
  };
  const sites = {
    forget: jest.fn(() => Promise.resolve()),
    toResolution: jest.fn((r: ReturnType<typeof row>) =>
      r.subdomain ? { canonicalHost: `${r.subdomain}.digimart360.com` } : null,
    ),
    state: jest.fn(() => 'UNPUBLISHED'),
  };
  const service = new SiteEditorService(
    { SITES_ROOT_DOMAIN: 'digimart360.com' } as ApiEnv,
    prisma as unknown as PrismaService,
    sites as unknown as SitesService,
    { status: () => null } as unknown as DomainService,
  );
  return { service, update, sites };
}

describe('SiteEditorService.update', () => {
  it('merges changes into the saved theme and keeps everything else', async () => {
    const { service, update } = setup();
    const site = await service.update('c1', { colors: { primary: '#112233', accent: '#eb6a0a' } });
    expect(site.theme.colors.primary).toBe('#112233');
    expect(site.theme.tagline).toBe('Since 1987');
    expect(site.theme.gaId).toBe('G-ABCD1234');
    expect(update.mock.calls[0]![0].data).toMatchObject({
      themeId: 'classic-industrial',
      themeVersion: 'v1',
    });
  });

  it('clears the tagline and analytics id with null', async () => {
    const { service } = setup();
    const site = await service.update('c1', { tagline: null, gaId: null });
    expect(site.theme.tagline).toBeUndefined();
    expect(site.theme.gaId).toBeUndefined();
  });

  it('switches template, starting on its latest version, and drops duplicate sections', async () => {
    const { service, update } = setup();
    const site = await service.update('c1', {
      template: 'export-pro',
      sections: ['hero', 'about', 'hero'],
    });
    expect(site.theme).toMatchObject({
      template: 'export-pro',
      version: 'v1',
      sections: ['hero', 'about'],
    });
    expect(update.mock.calls[0]![0].data).toMatchObject({ themeId: 'export-pro' });
  });

  it('rejects an unknown template version', async () => {
    const { service } = setup();
    await expect(service.update('c1', { version: 'v9' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('changes the subdomain only while unpublished, and clears cached hosts', async () => {
    const { service, sites } = setup();
    const site = await service.update('c1', { subdomain: 'acme-india' });
    expect(site.host).toBe('acme-india.digimart360.com');
    expect(sites.forget).toHaveBeenCalledTimes(2);

    const published = setup(row({ siteStatus: 'PUBLISHED' }));
    await expect(published.service.update('c1', { subdomain: 'other' })).rejects.toMatchObject({
      code: 'SUBDOMAIN_LOCKED',
    });
    // Re-sending the current address is not a change.
    await expect(published.service.update('c1', { subdomain: 'acme' })).resolves.toBeDefined();
  });

  it('reports a taken subdomain', async () => {
    const { service, update } = setup();
    update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(service.update('c1', { subdomain: 'taken' })).rejects.toMatchObject({
      code: 'SUBDOMAIN_TAKEN',
    });
  });

  it('needs a company', async () => {
    await expect(setup().service.update('', {})).rejects.toMatchObject({
      code: 'COMPANY_REQUIRED',
    });
  });
});

describe('SiteEditorService publish', () => {
  it('publishes when approved, on a paid plan and with a subdomain', async () => {
    const { service, update, sites } = setup();
    const site = await service.publish('c1');
    expect(update.mock.calls[0]![0].data).toEqual({ siteStatus: 'PUBLISHED' });
    expect(site.canPublish).toBe(true);
    expect(sites.forget).toHaveBeenCalled();
  });

  it.each([
    [{ status: 'PENDING' }, 'COMPANY_NOT_APPROVED'],
    [{ planTier: 0 }, 'PLAN_REQUIRED'],
    [{ subdomain: null }, 'SUBDOMAIN_REQUIRED'],
  ])('refuses to publish %o', async (change, blocker) => {
    const { service, update } = setup(row(change));
    await expect(service.publish('c1')).rejects.toMatchObject({ code: 'SITE_CANNOT_PUBLISH' });
    expect(update).not.toHaveBeenCalled();
    expect((await service.get('c1')).blockers.map((b) => b.code)).toEqual([blocker]);
  });

  it('unpublishes', async () => {
    const { service, update } = setup(row({ siteStatus: 'PUBLISHED' }));
    await service.unpublish('c1');
    expect(update.mock.calls[0]![0].data).toEqual({ siteStatus: 'UNPUBLISHED' });
  });
});

describe('SiteEditorService.get', () => {
  it('suggests a subdomain from the company slug and lists the templates', async () => {
    const site = await setup(row({ subdomain: null })).service.get('c1');
    expect(site.suggestedSubdomain).toBe('acme-industries');
    expect(site.host).toBeNull();
    expect(site.templates.map((t) => t.id)).toEqual([
      'classic-industrial',
      'modern-minimal',
      'export-pro',
    ]);
    expect(site.poweredBy).toBe(true);
  });
});
