'use client';

import { Input, Select, Switch, Textarea } from '@digimart/ui';
import Image from 'next/image';
import { type FormEvent, useState } from 'react';
import { CollectionManager, FormFooter, useAdminSave } from '@/components/admin/collection-manager';
import { type ImageValue, SingleImageField } from '@/components/media/image-uploader';
import type { AdminBanner, AdminBrand, AdminStat, AdminTestimonial } from '@/lib/admin';
import { clientApi, unwrap } from '@/lib/client-api';

type FormActions = { done: () => void; cancel: () => void };

/** Existing image as a field value (seed images have no public id; they are never re-sent). */
const imageValue = (url: string | null | undefined): ImageValue | null =>
  url ? { url, publicId: '' } : null;

/** The image to send: only when it changed (`null` clears it). */
function changedImage(
  value: ImageValue | null,
  original: string | null | undefined,
): { url: string; publicId: string } | null | undefined {
  if ((value?.url ?? null) === (original ?? null)) return undefined;
  return value ? { url: value.url, publicId: value.publicId } : null;
}

const fieldError = (errors: Record<string, string>, key: string) =>
  errors[key] ?? errors[`${key}.url`] ?? errors[`${key}.publicId`];

const ordered = <T extends { sortOrder: number }>(items: T[]) =>
  [...items].sort((a, b) => a.sortOrder - b.sortOrder);

/* ───────────── banners ───────────── */

function BannerForm({ item, actions }: { item: AdminBanner | null; actions: FormActions }) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [subtitle, setSubtitle] = useState(item?.subtitle ?? '');
  const [image, setImage] = useState(imageValue(item?.image.url));
  const [mobileImage, setMobileImage] = useState(imageValue(item?.mobileImage?.url));
  const [ctaLabel, setCtaLabel] = useState(item?.ctaLabel ?? '');
  const [ctaHref, setCtaHref] = useState(item?.ctaHref ?? '');
  const [isActive, setActive] = useState(item?.isActive ?? true);

  const { submit, pending, errors, formError } = useAdminSave(async () => {
    const common = {
      title,
      subtitle,
      ctaLabel,
      isActive,
      mobileImage: changedImage(mobileImage, item?.mobileImage?.url),
    };
    if (item) {
      const img = changedImage(image, item.image.url);
      return unwrap(
        clientApi.PATCH('/api/v1/admin/banners/{id}', {
          params: { path: { id: item.id } },
          body: {
            ...common,
            ctaHref: ctaHref.trim() ? ctaHref.trim() : null,
            ...(img ? { image: img } : {}),
          },
        }),
      );
    }
    if (!image) throw new Error('Upload a banner image.');
    return unwrap(
      clientApi.POST('/api/v1/admin/banners', {
        body: {
          ...common,
          mobileImage: common.mobileImage ?? undefined,
          ctaHref: ctaHref.trim() || undefined,
          image: { url: image.url, publicId: image.publicId },
        },
      }),
    );
  }, actions.done);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit(undefined);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input
        label="Headline"
        required
        maxLength={120}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={errors.title}
      />
      <Input
        label="Subtitle"
        maxLength={240}
        value={subtitle}
        onChange={(e) => setSubtitle(e.target.value)}
        error={errors.subtitle}
      />
      <SingleImageField
        label="Banner image"
        hint="Wide image, at least 1600 × 500 px. Keep text out of the image."
        purpose="cms"
        aspect="banner"
        value={image}
        onChange={setImage}
        error={fieldError(errors, 'image')}
      />
      <SingleImageField
        label="Mobile image (optional)"
        hint="Taller crop for phones, about 800 × 600 px."
        purpose="cms"
        aspect="banner"
        value={mobileImage}
        onChange={setMobileImage}
        error={fieldError(errors, 'mobileImage')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Button label"
          maxLength={40}
          value={ctaLabel}
          onChange={(e) => setCtaLabel(e.target.value)}
          error={errors.ctaLabel}
          placeholder="Post Requirement"
        />
        <Input
          label="Button link"
          maxLength={300}
          value={ctaHref}
          onChange={(e) => setCtaHref(e.target.value)}
          error={errors.ctaHref}
          placeholder="/post-requirement"
          hint="A path like /category/textiles or a full https:// link."
        />
      </div>
      <Switch label="Show on the homepage" checked={isActive} onChange={setActive} />
      <FormFooter pending={pending} formError={formError} onCancel={actions.cancel} />
    </form>
  );
}

export function BannersManager({ items }: { items: AdminBanner[] }) {
  return (
    <CollectionManager
      noun="banner"
      items={ordered(items)}
      label={(b) => b.title}
      emptyHint="Add 3–6 banners; the homepage slider shows the first six that are switched on."
      api={{
        setActive: (id, isActive) =>
          unwrap(
            clientApi.PATCH('/api/v1/admin/banners/{id}', {
              params: { path: { id } },
              body: { isActive },
            }),
          ),
        remove: (id) =>
          unwrap(clientApi.DELETE('/api/v1/admin/banners/{id}', { params: { path: { id } } })),
        reorder: (ids) =>
          unwrap(clientApi.POST('/api/v1/admin/banners/reorder', { body: { ids } })),
      }}
      columns={[
        {
          header: 'Banner',
          cell: (b) => (
            <div className="flex min-w-72 items-center gap-3">
              <span className="relative h-12 w-32 shrink-0 overflow-hidden rounded-control bg-white shadow-neu-inset">
                <Image
                  src={b.image.thumb}
                  alt=""
                  fill
                  unoptimized
                  sizes="128px"
                  className="object-cover"
                />
              </span>
              <span>
                <span className="block font-medium">{b.title}</span>
                {b.subtitle ? <span className="block text-xs text-muted">{b.subtitle}</span> : null}
              </span>
            </div>
          ),
        },
        {
          header: 'Button',
          cell: (b) =>
            b.ctaLabel ? (
              <span>
                {b.ctaLabel}
                <span className="block text-xs text-muted">{b.ctaHref}</span>
              </span>
            ) : (
              <span className="text-muted">—</span>
            ),
        },
      ]}
      renderForm={(item, actions) => <BannerForm item={item} actions={actions} />}
    />
  );
}

/* ───────────── brands ───────────── */

function BrandForm({ item, actions }: { item: AdminBrand | null; actions: FormActions }) {
  const [name, setName] = useState(item?.name ?? '');
  const [logo, setLogo] = useState(imageValue(item?.logo));
  const [href, setHref] = useState(item?.href ?? '');
  const [isActive, setActive] = useState(item?.isActive ?? true);

  const { submit, pending, errors, formError } = useAdminSave(async () => {
    if (item) {
      const img = changedImage(logo, item.logo);
      return unwrap(
        clientApi.PATCH('/api/v1/admin/brands/{id}', {
          params: { path: { id: item.id } },
          body: {
            name,
            isActive,
            href: href.trim() ? href.trim() : null,
            ...(img ? { logo: img } : {}),
          },
        }),
      );
    }
    if (!logo) throw new Error('Upload the brand logo.');
    return unwrap(
      clientApi.POST('/api/v1/admin/brands', {
        body: {
          name,
          isActive,
          href: href.trim() || undefined,
          logo: { url: logo.url, publicId: logo.publicId },
        },
      }),
    );
  }, actions.done);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(undefined);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <Input
        label="Brand name"
        required
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      <SingleImageField
        label="Logo"
        hint="Transparent PNG or WebP works best. Shown in greyscale until hovered."
        purpose="cms"
        value={logo}
        onChange={setLogo}
        error={fieldError(errors, 'logo')}
      />
      <Input
        label="Link (optional)"
        maxLength={300}
        value={href}
        onChange={(e) => setHref(e.target.value)}
        error={errors.href}
        placeholder="/company/surat-silk-mills"
      />
      <Switch label="Show on the homepage" checked={isActive} onChange={setActive} />
      <FormFooter pending={pending} formError={formError} onCancel={actions.cancel} />
    </form>
  );
}

export function BrandsManager({ items }: { items: AdminBrand[] }) {
  return (
    <CollectionManager
      noun="brand"
      items={ordered(items)}
      label={(b) => b.name}
      emptyHint="Platinum sellers appear in the Premium Brands strip automatically; logos added here fill the rest."
      api={{
        setActive: (id, isActive) =>
          unwrap(
            clientApi.PATCH('/api/v1/admin/brands/{id}', {
              params: { path: { id } },
              body: { isActive },
            }),
          ),
        remove: (id) =>
          unwrap(clientApi.DELETE('/api/v1/admin/brands/{id}', { params: { path: { id } } })),
        reorder: (ids) => unwrap(clientApi.POST('/api/v1/admin/brands/reorder', { body: { ids } })),
      }}
      columns={[
        {
          header: 'Brand',
          cell: (b) => (
            <div className="flex min-w-56 items-center gap-3">
              <span className="relative h-10 w-24 shrink-0 overflow-hidden rounded-control bg-white shadow-neu-inset">
                <Image
                  src={b.logo}
                  alt=""
                  fill
                  unoptimized
                  sizes="96px"
                  className="object-contain"
                />
              </span>
              <span className="font-medium">{b.name}</span>
            </div>
          ),
        },
        { header: 'Link', cell: (b) => b.href ?? <span className="text-muted">—</span> },
      ]}
      renderForm={(item, actions) => <BrandForm item={item} actions={actions} />}
    />
  );
}

/* ───────────── testimonials ───────────── */

function TestimonialForm({
  item,
  actions,
}: {
  item: AdminTestimonial | null;
  actions: FormActions;
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [company, setCompany] = useState(item?.company ?? '');
  const [role, setRole] = useState<'BUYER' | 'SELLER'>(item?.role ?? 'BUYER');
  const [quote, setQuote] = useState(item?.quote ?? '');
  const [avatar, setAvatar] = useState(imageValue(item?.avatar));
  const [isActive, setActive] = useState(item?.isActive ?? true);

  const { submit, pending, errors, formError } = useAdminSave(async () => {
    const body = { name, company, role, quote, isActive };
    if (item) {
      const img = changedImage(avatar, item.avatar);
      return unwrap(
        clientApi.PATCH('/api/v1/admin/testimonials/{id}', {
          params: { path: { id: item.id } },
          body: { ...body, ...(img !== undefined ? { avatar: img } : {}) },
        }),
      );
    }
    return unwrap(
      clientApi.POST('/api/v1/admin/testimonials', {
        body: {
          ...body,
          avatar: avatar ? { url: avatar.url, publicId: avatar.publicId } : undefined,
        },
      }),
    );
  }, actions.done);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(undefined);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <Input
          label="Company"
          maxLength={120}
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          error={errors.company}
        />
      </div>
      <Select
        label="Speaks as a"
        value={role}
        onChange={(e) => setRole(e.target.value as 'BUYER' | 'SELLER')}
        options={[
          { value: 'BUYER', label: 'Buyer' },
          { value: 'SELLER', label: 'Seller' },
        ]}
      />
      <Textarea
        label="Quote"
        required
        maxLength={600}
        rows={4}
        value={quote}
        onChange={(e) => setQuote(e.target.value)}
        error={errors.quote}
      />
      <SingleImageField
        label="Photo (optional)"
        purpose="cms"
        value={avatar}
        onChange={setAvatar}
        error={fieldError(errors, 'avatar')}
      />
      <Switch label="Show on the homepage" checked={isActive} onChange={setActive} />
      <FormFooter pending={pending} formError={formError} onCancel={actions.cancel} />
    </form>
  );
}

export function TestimonialsManager({ items }: { items: AdminTestimonial[] }) {
  return (
    <CollectionManager
      noun="testimonial"
      items={ordered(items)}
      label={(t) => t.name}
      emptyHint="Short quotes from real buyers and sellers build trust on the homepage."
      api={{
        setActive: (id, isActive) =>
          unwrap(
            clientApi.PATCH('/api/v1/admin/testimonials/{id}', {
              params: { path: { id } },
              body: { isActive },
            }),
          ),
        remove: (id) =>
          unwrap(clientApi.DELETE('/api/v1/admin/testimonials/{id}', { params: { path: { id } } })),
        reorder: (ids) =>
          unwrap(clientApi.POST('/api/v1/admin/testimonials/reorder', { body: { ids } })),
      }}
      columns={[
        {
          header: 'Person',
          cell: (t) => (
            <span className="block min-w-40">
              <span className="block font-medium">{t.name}</span>
              <span className="block text-xs text-muted">
                {t.role === 'BUYER' ? 'Buyer' : 'Seller'}
                {t.company ? ` · ${t.company}` : ''}
              </span>
            </span>
          ),
        },
        {
          header: 'Quote',
          cell: (t) => <span className="line-clamp-2 max-w-prose">{t.quote}</span>,
        },
      ]}
      renderForm={(item, actions) => <TestimonialForm item={item} actions={actions} />}
    />
  );
}

/* ───────────── stats ───────────── */

function StatForm({ item, actions }: { item: AdminStat | null; actions: FormActions }) {
  const [key, setKey] = useState(item?.key ?? '');
  const [label, setLabel] = useState(item?.label ?? '');
  const [value, setValue] = useState(item?.value ?? '');
  const [isActive, setActive] = useState(item?.isActive ?? true);

  const { submit, pending, errors, formError } = useAdminSave(async () => {
    const body = { key, label, value, isActive };
    return item
      ? unwrap(
          clientApi.PATCH('/api/v1/admin/stats/{id}', {
            params: { path: { id: item.id } },
            body,
          }),
        )
      : unwrap(clientApi.POST('/api/v1/admin/stats', { body }));
  }, actions.done);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(undefined);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Value"
          required
          maxLength={20}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={errors.value}
          placeholder="10L+"
        />
        <Input
          label="Label"
          required
          maxLength={40}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          error={errors.label}
          placeholder="Products & Services"
        />
      </div>
      <Input
        label="Key"
        required
        maxLength={40}
        value={key}
        onChange={(e) => setKey(e.target.value)}
        error={errors.key}
        placeholder="products"
        hint="A stable identifier for apps: lower-case letters, digits and hyphens."
      />
      <Switch label="Show on the homepage" checked={isActive} onChange={setActive} />
      <FormFooter pending={pending} formError={formError} onCancel={actions.cancel} />
    </form>
  );
}

export function StatsManager({ items }: { items: AdminStat[] }) {
  return (
    <CollectionManager
      noun="stat"
      items={ordered(items)}
      label={(s) => s.label}
      emptyHint="Trust stats like “10L+ Products” appear under the homepage slider."
      api={{
        setActive: (id, isActive) =>
          unwrap(
            clientApi.PATCH('/api/v1/admin/stats/{id}', {
              params: { path: { id } },
              body: { isActive },
            }),
          ),
        remove: (id) =>
          unwrap(clientApi.DELETE('/api/v1/admin/stats/{id}', { params: { path: { id } } })),
        reorder: (ids) => unwrap(clientApi.POST('/api/v1/admin/stats/reorder', { body: { ids } })),
      }}
      columns={[
        {
          header: 'Stat',
          cell: (s) => (
            <span>
              <span className="font-heading text-lg font-semibold">{s.value}</span> {s.label}
            </span>
          ),
        },
        { header: 'Key', cell: (s) => <code className="text-xs">{s.key}</code> },
      ]}
      renderForm={(item, actions) => <StatForm item={item} actions={actions} />}
    />
  );
}
