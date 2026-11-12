'use client';

import { type SiteSection } from '@digimart/shared';
import { Button, Input, Switch, Textarea } from '@digimart/ui';
import { ImagePlus, Plus } from 'lucide-react';
import { SingleImageField } from '@/components/media/image-uploader';
import {
  moveItem,
  SECTION_LABELS,
  sectionRows,
  toggleSection,
  type ThemeDraft,
} from '@/lib/sites/editor';
import { Panel, type PartProps, replaceAt, RowControls } from './parts';

const asImage = (url: string) => (url ? { url, publicId: '', alt: null } : null);

type Banner = ThemeDraft['heroBanners'][number];
type Certificate = ThemeDraft['certificates'][number];
type GalleryItem = ThemeDraft['galleryImages'][number];

/** Hero slides: image, headline, optional subtitle and button. Empty = the company banner. */
export function BannerSection({ draft, set, errors }: PartProps) {
  const banners = draft.heroBanners;
  const update = (index: number, change: Partial<Banner>) =>
    set('heroBanners', replaceAt(banners, index, { ...banners[index]!, ...change }));
  return (
    <Panel
      title="Hero banners"
      description="Large images at the top of your home page, up to 6. Leave empty to use your company banner with your name and tagline."
    >
      {banners.length === 0 ? (
        <p className="text-sm text-muted">No banners yet.</p>
      ) : (
        <ol className="flex flex-col gap-5">
          {banners.map((banner, index) => (
            <li
              key={index}
              className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-neu-inset"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-medium">Banner {index + 1}</h3>
                <RowControls
                  name={`banner ${index + 1}`}
                  index={index}
                  count={banners.length}
                  onMove={(to) => set('heroBanners', moveItem(banners, index, to))}
                  onRemove={() => set('heroBanners', replaceAt(banners, index, null))}
                />
              </div>
              <SingleImageField
                label="Image"
                aspect="banner"
                hint="Wide image, at least 1600 px across. JPG, PNG or WebP, up to 5 MB."
                value={asImage(banner.image)}
                onChange={(image) => update(index, { image: image?.url ?? '' })}
                error={errors[`heroBanners.${index}.image`]}
              />
              <Input
                label="Headline"
                required
                maxLength={90}
                value={banner.headline}
                onChange={(e) => update(index, { headline: e.target.value })}
                error={errors[`heroBanners.${index}.headline`]}
              />
              <Input
                label="Subtitle"
                maxLength={200}
                value={banner.subtitle ?? ''}
                onChange={(e) => update(index, { subtitle: e.target.value })}
                error={errors[`heroBanners.${index}.subtitle`]}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Button text"
                  maxLength={30}
                  value={banner.ctaLabel ?? ''}
                  onChange={(e) => update(index, { ctaLabel: e.target.value })}
                  error={errors[`heroBanners.${index}.ctaLabel`]}
                />
                <Input
                  label="Button link"
                  hint="For example /products or /contact"
                  maxLength={300}
                  value={banner.ctaHref ?? ''}
                  onChange={(e) => update(index, { ctaHref: e.target.value })}
                  error={errors[`heroBanners.${index}.ctaHref`]}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
      {banners.length < 6 ? (
        <div>
          <Button
            variant="neutral"
            size="sm"
            leftIcon={<Plus />}
            onClick={() => set('heroBanners', [...banners, { image: '', headline: '' }])}
          >
            Add banner
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}

/** Which home sections show, and in what order. */
export function SectionOrder({ draft, set }: PartProps) {
  const rows = sectionRows(draft.sections);
  const shown = draft.sections.length;
  return (
    <Panel
      title="Home page sections"
      description="Switch sections on or off and put them in the order you like. Sections with nothing to show, such as featured products when you have none, are skipped automatically."
    >
      <ul className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <li
            key={row.key}
            className="flex items-center justify-between gap-3 rounded-control bg-surface px-3 py-2 shadow-neu-raised-sm"
          >
            <Switch
              className="min-w-0 flex-1"
              label={SECTION_LABELS[row.key]}
              checked={row.visible}
              onChange={(show) => set('sections', toggleSection(draft.sections, row.key, show))}
            />
            {row.visible ? (
              <RowControls
                name={SECTION_LABELS[row.key]}
                index={index}
                count={shown}
                onMove={(to) => set('sections', moveItem<SiteSection>(draft.sections, index, to))}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Uploaded certificates (ISO, FSSAI, ...), shown with your verified credentials. */
export function CertificateSection({ draft, set, errors }: PartProps) {
  const items = draft.certificates;
  const update = (index: number, change: Partial<Certificate>) =>
    set('certificates', replaceAt(items, index, { ...items[index]!, ...change }));
  return (
    <Panel
      title="Certificates"
      description="Add ISO, FSSAI, export or quality certificates. Your verified GST, IEC and supplier badges are shown automatically."
    >
      {items.length ? (
        <ul className="flex flex-col gap-5">
          {items.map((item, index) => (
            <li
              key={index}
              className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-neu-inset"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-medium">Certificate {index + 1}</h3>
                <RowControls
                  name={`certificate ${index + 1}`}
                  index={index}
                  count={items.length}
                  onMove={(to) => set('certificates', moveItem(items, index, to))}
                  onRemove={() => set('certificates', replaceAt(items, index, null))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Name"
                  required
                  maxLength={80}
                  placeholder="ISO 9001:2015"
                  value={item.name}
                  onChange={(e) => update(index, { name: e.target.value })}
                  error={errors[`certificates.${index}.name`]}
                />
                <Input
                  label="Issued by"
                  maxLength={80}
                  value={item.issuer ?? ''}
                  onChange={(e) => update(index, { issuer: e.target.value })}
                  error={errors[`certificates.${index}.issuer`]}
                />
              </div>
              <SingleImageField
                label="Certificate image (optional)"
                hint="A clear photo or scan."
                value={asImage(item.image ?? '')}
                onChange={(image) => update(index, { image: image?.url ?? '' })}
                error={errors[`certificates.${index}.image`]}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No certificates added.</p>
      )}
      {items.length < 20 ? (
        <div>
          <Button
            variant="neutral"
            size="sm"
            leftIcon={<Plus />}
            onClick={() => set('certificates', [...items, { name: '' }])}
          >
            Add certificate
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}

/** The optional Gallery page: extra photos first, then your product photos. */
export function GallerySection({ draft, set, errors }: PartProps) {
  const items = draft.galleryImages;
  const update = (index: number, change: Partial<GalleryItem>) =>
    set('galleryImages', replaceAt(items, index, { ...items[index]!, ...change }));
  return (
    <Panel
      title="Gallery"
      description="A photo page for your factory, team and work. Your product photos are added after these."
    >
      <Switch
        label="Show the Gallery page"
        checked={draft.gallery}
        onChange={(on) => set('gallery', on)}
      />
      {draft.gallery ? (
        <>
          {items.length ? (
            <ul className="flex flex-col gap-4">
              {items.map((item, index) => (
                <li
                  key={index}
                  className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-neu-inset"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-medium">Photo {index + 1}</h3>
                    <RowControls
                      name={`photo ${index + 1}`}
                      index={index}
                      count={items.length}
                      onMove={(to) => set('galleryImages', moveItem(items, index, to))}
                      onRemove={() => set('galleryImages', replaceAt(items, index, null))}
                    />
                  </div>
                  <SingleImageField
                    label="Photo"
                    aspect="banner"
                    value={asImage(item.image)}
                    onChange={(image) => update(index, { image: image?.url ?? '' })}
                    error={errors[`galleryImages.${index}.image`]}
                  />
                  <Input
                    label="Caption"
                    maxLength={120}
                    value={item.caption ?? ''}
                    onChange={(e) => update(index, { caption: e.target.value })}
                    error={errors[`galleryImages.${index}.caption`]}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          {items.length < 40 ? (
            <div>
              <Button
                variant="neutral"
                size="sm"
                leftIcon={<ImagePlus />}
                onClick={() => set('galleryImages', [...items, { image: '' }])}
              >
                Add photo
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}

const SOCIALS = [
  ['facebook', 'Facebook'],
  ['instagram', 'Instagram'],
  ['linkedin', 'LinkedIn'],
  ['youtube', 'YouTube'],
  ['x', 'X (Twitter)'],
] as const;

/** Contact details shown, social links, search-engine text and Google Analytics. */
export function ContactAndSeoSection({ draft, set, errors }: PartProps) {
  return (
    <>
      <Panel
        title="Contact details"
        description="Your contact details are shown in full on your own website. Hide any you prefer to keep for the enquiry form."
      >
        <div className="flex flex-col gap-3">
          {(
            [
              ['showPhone', 'Show phone number'],
              ['showEmail', 'Show email address'],
              ['showAddress', 'Show address'],
            ] as const
          ).map(([key, label]) => (
            <Switch
              key={key}
              label={label}
              checked={draft.contact[key]}
              onChange={(on) => set('contact', { ...draft.contact, [key]: on })}
            />
          ))}
        </div>
      </Panel>

      <Panel title="Social links" description="Full web addresses starting with https://.">
        <div className="grid gap-4 sm:grid-cols-2">
          {SOCIALS.map(([key, label]) => (
            <Input
              key={key}
              label={label}
              type="url"
              inputMode="url"
              maxLength={300}
              placeholder="https://"
              value={draft.social[key] ?? ''}
              onChange={(e) => set('social', { ...draft.social, [key]: e.target.value })}
              error={errors[`social.${key}`]}
            />
          ))}
        </div>
      </Panel>

      <Panel
        title="Search engines and analytics"
        description="How your website appears in Google results. Leave blank to use your company name and tagline."
      >
        <Input
          label="Page title"
          maxLength={70}
          value={draft.seo.title ?? ''}
          onChange={(e) => set('seo', { ...draft.seo, title: e.target.value })}
          error={errors['seo.title']}
        />
        <Textarea
          label="Description"
          maxLength={170}
          rows={3}
          hint="Up to 170 characters."
          value={draft.seo.description ?? ''}
          onChange={(e) => set('seo', { ...draft.seo, description: e.target.value })}
          error={errors['seo.description']}
        />
        <Input
          label="Google Analytics 4 ID"
          hint="Looks like G-XXXXXXXXXX. Optional."
          maxLength={14}
          autoCapitalize="characters"
          value={draft.gaId ?? ''}
          onChange={(e) => set('gaId', e.target.value)}
          error={errors.gaId}
        />
      </Panel>
    </>
  );
}
