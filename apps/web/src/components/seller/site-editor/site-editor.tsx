'use client';

import {
  SITE_TEMPLATES,
  type SiteBlocker,
  type SiteTemplateId,
  subdomainSchema,
  updateSiteSchema,
} from '@digimart/shared';
import {
  Badge,
  type BadgeVariant,
  Button,
  buttonClasses,
  Card,
  Input,
  RadioGroup,
  useToast,
} from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { ExternalLink, Eye, Globe, Monitor, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { friendlyError, sameDraft, type ThemeDraft, toUpdate } from '@/lib/sites/editor';
import { revalidateMySite } from '@/lib/sites/revalidate';
import type { SellerSite } from '@/lib/seller';
import {
  BannerSection,
  CertificateSection,
  ContactAndSeoSection,
  GallerySection,
  SectionOrder,
} from './content-sections';
import { DomainPanel } from './domain-panel';
import { Panel, type PartProps } from './parts';

const STATE: Record<SellerSite['state'], { label: string; variant: BadgeVariant }> = {
  LIVE: { label: 'Live', variant: 'success' },
  UNPUBLISHED: { label: 'Not published', variant: 'neutral' },
  PLAN_EXPIRED: { label: 'Plan expired', variant: 'warning' },
  SUSPENDED: { label: 'Suspended', variant: 'danger' },
};

const BLOCKER_LINK: Record<SiteBlocker, { href: string; label: string }> = {
  COMPANY_NOT_APPROVED: { href: '/seller/profile', label: 'Open company profile' },
  PLAN_REQUIRED: { href: '/seller/billing', label: 'See plans' },
  SUBDOMAIN_REQUIRED: { href: '#site-address', label: 'Choose address' },
};

/** `#rrggbb` for the native colour picker, which rejects anything else. */
const pickerValue = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000');

function ColorField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-end gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium text-navy">
          {label} picker
        </label>
        <input
          id={id}
          type="color"
          value={pickerValue(value)}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-14 cursor-pointer rounded-control border border-edge bg-surface p-1"
        />
      </div>
      <Input
        className="min-w-0 flex-1"
        label={label}
        maxLength={7}
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value.trim())}
        error={error}
      />
    </div>
  );
}

/**
 * An iframe laid out at a real device width (1280 px or 390 px) and scaled down to fit its
 * column, so the site's responsive layout matches what visitors on that device get.
 */
function ScaledFrame({
  title,
  src,
  designWidth,
}: {
  title: string;
  src: string;
  designWidth: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scale = width ? Math.min(1, width / designWidth) : 1;
  const height = 560;
  return (
    <div
      ref={box}
      className="overflow-hidden rounded-control bg-white shadow-neu-inset"
      style={{ height }}
    >
      <iframe
        title={title}
        src={src}
        className="block origin-top-left border-0"
        style={{
          width: designWidth,
          height: height / scale,
          transform: `scale(${scale})`,
          marginInline: designWidth * scale < width ? (width - designWidth * scale) / 2 : 0,
        }}
      />
    </div>
  );
}

/** "My Website": edit the theme, choose the address, preview, publish. */
export function SiteEditor({
  site: initial,
  liveUrl,
}: {
  site: SellerSite;
  liveUrl: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<ThemeDraft>(initial.theme);
  const [subdomain, setSubdomain] = useState(initial.subdomain ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [previewKey, setPreviewKey] = useState(0);
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');

  const set: PartProps['set'] = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      for (const path of Object.keys(next))
        if (path === key || path.startsWith(`${key}.`)) delete next[path];
      return next;
    });
  };

  const subdomainChanged = subdomain.trim().toLowerCase() !== (saved.subdomain ?? '');
  const dirty = !sameDraft(draft, saved.theme) || subdomainChanged;
  const locked = saved.status === 'PUBLISHED';

  function adopt(site: SellerSite) {
    setSaved(site);
    setDraft(site.theme);
    setSubdomain(site.subdomain ?? '');
    setErrors({});
    setPreviewKey((k) => k + 1);
    router.refresh();
  }

  const save = useMutation({
    mutationFn: (body: ReturnType<typeof updateSiteSchema.parse>) =>
      unwrap(clientApi.PATCH('/api/v1/seller/site', { body })),
    onSuccess: async (site) => {
      adopt(site);
      toast.show({ title: 'Website saved', variant: 'success' });
      await revalidateMySite();
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        const fields = Object.fromEntries(
          error.details.map((d) => [d.path, friendlyError(d.path, d.message)]),
        );
        setErrors(fields);
        if (!error.details.length) toast.show({ title: error.message, variant: 'error' });
      } else {
        toast.show({ title: errorMessage(error), variant: 'error' });
      }
    },
  });

  const publish = useMutation({
    mutationFn: (action: 'publish' | 'unpublish') =>
      unwrap(
        action === 'publish'
          ? clientApi.POST('/api/v1/seller/site/publish')
          : clientApi.POST('/api/v1/seller/site/unpublish'),
      ),
    onSuccess: async (site, action) => {
      adopt(site);
      toast.show({
        title: action === 'publish' ? 'Your website is live' : 'Your website is offline',
        variant: 'success',
      });
      await revalidateMySite();
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });

  function submit() {
    const address = subdomainChanged ? subdomain.trim().toLowerCase() : null;
    if (address) {
      const checked = subdomainSchema.safeParse(address);
      if (!checked.success) {
        setErrors({ subdomain: checked.error.issues[0]?.message ?? 'Check the address.' });
        return;
      }
    }
    const parsed = updateSiteSchema.safeParse(toUpdate(draft, address));
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [
            i.path.join('.'),
            friendlyError(i.path.join('.'), i.message),
          ]),
        ),
      );
      toast.show({ title: 'Please fix the highlighted fields', variant: 'error' });
      return;
    }
    save.mutate(parsed.data);
  }

  const state = STATE[saved.state];
  const hasErrors = Object.keys(errors).length > 0;
  const part: PartProps = { draft, set, errors };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <Card as="section" aria-labelledby="site-status" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="site-status" className="text-lg font-semibold">
                Website status
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-teal">
                <Badge variant={state.variant}>{state.label}</Badge>
                {saved.state === 'LIVE' && liveUrl ? (
                  <a
                    href={liveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-medium text-brand-strong hover:underline"
                  >
                    {saved.host}
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
              </p>
            </div>
            {locked ? (
              <Button
                variant="neutral"
                loading={publish.isPending}
                onClick={() => publish.mutate('unpublish')}
              >
                Unpublish
              </Button>
            ) : (
              <Button
                variant="primary"
                leftIcon={<Globe />}
                loading={publish.isPending}
                disabled={!saved.canPublish || dirty}
                onClick={() => publish.mutate('publish')}
              >
                Publish website
              </Button>
            )}
          </div>

          {saved.state === 'PLAN_EXPIRED' ? (
            <p role="status" className="text-sm text-navy">
              Your plan has expired, so visitors see a friendly placeholder instead of your website.
              Renew your plan to bring it back.{' '}
              <Link
                href="/seller/billing"
                className="font-medium text-brand-strong hover:underline"
              >
                See plans
              </Link>
            </p>
          ) : null}
          {!locked && saved.blockers.length ? (
            <ul className="flex flex-col gap-2 text-sm text-navy">
              {saved.blockers.map((b) => (
                <li key={b.code} className="flex flex-wrap items-center gap-x-2">
                  {b.message}
                  <Link
                    href={BLOCKER_LINK[b.code].href}
                    className="font-medium text-brand-strong hover:underline"
                  >
                    {BLOCKER_LINK[b.code].label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {!locked && saved.canPublish && dirty ? (
            <p className="text-sm text-muted">Save your changes before publishing.</p>
          ) : null}
          {saved.poweredBy ? (
            <p className="text-sm text-muted">
              Your plan shows a small &ldquo;Powered by Digimart 360&rdquo; link in the footer.
              Platinum removes it.
            </p>
          ) : null}
        </Card>

        <Panel
          title="Website address"
          description={`Your website is served at your own address under ${saved.rootDomain}.`}
        >
          <div id="site-address" className="flex flex-col gap-2">
            <div className="flex items-start gap-2">
              <Input
                className="min-w-0 flex-1"
                label="Address"
                spellCheck={false}
                autoCapitalize="none"
                maxLength={40}
                disabled={locked}
                placeholder={saved.suggestedSubdomain ?? 'your-company'}
                value={subdomain}
                onChange={(e) => {
                  setSubdomain(e.target.value);
                  setErrors((c) => ({ ...c, subdomain: '' }));
                }}
                error={errors.subdomain || undefined}
                hint={
                  locked
                    ? 'Unpublish your website to change its address.'
                    : `${subdomain.trim().toLowerCase() || 'your-company'}.${saved.rootDomain}`
                }
              />
              <span aria-hidden="true" className="mt-9 hidden text-sm text-muted sm:block">
                .{saved.rootDomain}
              </span>
            </div>
            {!locked && !subdomain && saved.suggestedSubdomain ? (
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSubdomain(saved.suggestedSubdomain ?? '')}
                >
                  Use {saved.suggestedSubdomain}
                </Button>
              </div>
            ) : null}
            {saved.customDomain ? (
              <p className="text-sm text-muted">
                Custom domain: {saved.customDomain}
                {saved.domainVerified ? ' (verified)' : ' (not verified yet)'}
              </p>
            ) : null}
          </div>
        </Panel>

        <DomainPanel
          site={saved}
          onChange={async (next) => {
            setSaved(next);
            router.refresh();
            await revalidateMySite();
          }}
        />

        <Panel
          title="Template"
          description="The look of your website. Your products, company details and photos fill it in, so you can switch any time."
        >
          <RadioGroup
            legend="Template"
            name="template"
            value={draft.template}
            onChange={(id) => {
              const template = id as SiteTemplateId;
              setDraft((c) => ({
                ...c,
                template,
                version: SITE_TEMPLATES[template].versions.at(-1) ?? 'v1',
              }));
            }}
            options={saved.templates.map((t) => ({
              value: t.id,
              label: t.label,
              description: t.description,
            }))}
          />
        </Panel>

        <Panel
          title="Brand"
          description="Text and button shades are darkened automatically where needed, so your site stays easy to read whatever colours you choose."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField
              label="Main colour"
              value={draft.colors.primary}
              onChange={(primary) => set('colors', { ...draft.colors, primary })}
              error={errors['colors.primary']}
            />
            <ColorField
              label="Accent colour"
              value={draft.colors.accent}
              onChange={(accent) => set('colors', { ...draft.colors, accent })}
              error={errors['colors.accent']}
            />
          </div>
          <Input
            label="Tagline"
            maxLength={160}
            hint="One line under your company name, for example 'Brass craftsmanship since 1987'."
            value={draft.tagline ?? ''}
            onChange={(e) => set('tagline', e.target.value)}
            error={errors.tagline}
          />
        </Panel>

        <BannerSection {...part} />
        <SectionOrder {...part} />
        <CertificateSection {...part} />
        <GallerySection {...part} />
        <ContactAndSeoSection {...part} />

        <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-3 shadow-neu-raised lg:bottom-4">
          <p role="status" className="text-sm text-navy">
            {hasErrors
              ? 'Some fields need attention.'
              : dirty
                ? 'You have unsaved changes.'
                : 'All changes saved.'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              disabled={!dirty || save.isPending}
              onClick={() => {
                setDraft(saved.theme);
                setSubdomain(saved.subdomain ?? '');
                setErrors({});
              }}
            >
              Discard
            </Button>
            <Button variant="primary" loading={save.isPending} disabled={!dirty} onClick={submit}>
              Save changes
            </Button>
          </div>
        </div>
      </div>

      <aside aria-labelledby="site-preview" className="min-w-0 xl:sticky xl:top-40 xl:self-start">
        <Link
          href="/seller/website/preview"
          target="_blank"
          className={`${buttonClasses({ variant: 'neutral', fullWidth: true })} xl:hidden`}
        >
          <Eye aria-hidden="true" className="size-4" />
          Preview website
          <span className="sr-only">(opens in a new tab)</span>
        </Link>
        <Card className="hidden flex-col gap-3 xl:flex">
          <div className="flex items-center justify-between gap-2">
            <h2 id="site-preview" className="text-lg font-semibold">
              Preview
            </h2>
            <div className="flex items-center gap-1" role="group" aria-label="Preview size">
              <Button
                variant={device === 'desktop' ? 'primary' : 'ghost'}
                size="sm"
                aria-pressed={device === 'desktop'}
                leftIcon={<Monitor />}
                onClick={() => setDevice('desktop')}
              >
                Desktop
              </Button>
              <Button
                variant={device === 'phone' ? 'primary' : 'ghost'}
                size="sm"
                aria-pressed={device === 'phone'}
                leftIcon={<Smartphone />}
                onClick={() => setDevice('phone')}
              >
                Phone
              </Button>
            </div>
          </div>
          <p className="text-sm text-muted">
            {dirty
              ? 'Shows your last saved version. Save to update the preview.'
              : 'Your home page as visitors will see it.'}
          </p>
          <ScaledFrame
            key={previewKey}
            title="Website preview"
            src="/seller/website/preview"
            designWidth={device === 'phone' ? 390 : 1280}
          />
          <Link
            href="/seller/website/preview"
            target="_blank"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand-strong hover:underline"
          >
            Open full preview
            <ExternalLink aria-hidden="true" className="size-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </Link>
        </Card>
      </aside>
    </div>
  );
}
