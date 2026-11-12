'use client';

import { Button, Input, Select, Switch, Textarea } from '@digimart/ui';
import { X } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';
import { FormFooter, useAdminSave } from '@/components/admin/collection-manager';
import { type ImageValue, SingleImageField } from '@/components/media/image-uploader';
import type { AdminCategory } from '@/lib/admin';
import { clientApi, unwrap } from '@/lib/client-api';

/** Suggested specification labels for products in this category (chips + add box). */
function SpecTemplateField({
  value,
  onChange,
  error,
}: {
  value: string[];
  onChange: (labels: string[]) => void;
  error?: string;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const label = draft.trim().slice(0, 60);
    if (!label) return;
    if (!value.some((v) => v.toLowerCase() === label.toLowerCase()) && value.length < 30) {
      onChange([...value, label]);
    }
    setDraft('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      add();
    }
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-navy">Suggested specification labels</legend>
      <p className="text-xs text-muted">
        Sellers see these as one-tap suggestions when they add products here, e.g. Material, Power,
        Size.
      </p>
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((label) => (
            <li
              key={label}
              className="inline-flex items-center gap-1 rounded-full py-1 pl-3 pr-1 text-sm shadow-neu-raised-sm"
            >
              {label}
              <button
                type="button"
                aria-label={`Remove ${label}`}
                onClick={() => onChange(value.filter((v) => v !== label))}
                className="rounded-full p-1 text-teal hover:text-danger-strong"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-end gap-2">
        <Input
          label="Add a label"
          hideLabel
          placeholder="Add a label and press Enter"
          value={draft}
          maxLength={60}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          className="flex-1"
        />
        <Button type="button" onClick={add} disabled={!draft.trim()}>
          Add
        </Button>
      </div>
      {error ? <p className="text-sm text-danger-strong">{error}</p> : null}
    </fieldset>
  );
}

export function CategoryForm({
  item,
  parentId: initialParent,
  topLevel,
  actions,
}: {
  item: AdminCategory | null;
  /** Pre-selected parent for "Add subcategory". */
  parentId: string | null;
  /** Possible parents: top-level categories. */
  topLevel: AdminCategory[];
  actions: { done: () => void; cancel: () => void };
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [slug, setSlug] = useState(item?.slug ?? '');
  const [parentId, setParentId] = useState(item ? item.parentId : initialParent);
  const [description, setDescription] = useState(item?.description ?? '');
  const [seoIntro, setSeoIntro] = useState(item?.seoIntro ?? '');
  const [image, setImage] = useState<ImageValue | null>(
    item?.image ? { url: item.image.url, publicId: '' } : null,
  );
  const [icon, setIcon] = useState(item?.icon ?? '');
  const [isTrending, setTrending] = useState(item?.isTrending ?? false);
  const [isActive, setActive] = useState(item?.isActive ?? true);
  const [specTemplate, setSpecs] = useState<string[]>(item?.specTemplate ?? []);

  const { submit, pending, errors, formError } = useAdminSave(() => {
    const imageChanged = (image?.url ?? null) !== (item?.image?.url ?? null);
    const imageBody = image ? { url: image.url, publicId: image.publicId } : null;
    const body = {
      name,
      parentId,
      description,
      seoIntro,
      icon,
      isTrending,
      isActive,
      specTemplate,
    };
    if (item) {
      return unwrap(
        clientApi.PATCH('/api/v1/admin/categories/{id}', {
          params: { path: { id: item.id } },
          body: {
            ...body,
            ...(slug !== item.slug ? { slug } : {}),
            ...(imageChanged ? { image: imageBody } : {}),
          },
        }),
      );
    }
    return unwrap(
      clientApi.POST('/api/v1/admin/categories', {
        body: {
          ...body,
          slug: slug.trim() || undefined,
          image: imageBody ?? undefined,
        },
      }),
    );
  }, actions.done);

  const hasChildren = (item?.childCount ?? 0) > 0;
  const parentOptions = [
    { value: '', label: 'None (top-level category)' },
    ...topLevel.filter((c) => c.id !== item?.id).map((c) => ({ value: c.id, label: c.name })),
  ];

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
          label="URL slug"
          maxLength={80}
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          error={errors.slug}
          placeholder={item ? undefined : 'Generated from the name'}
          hint={
            item && slug !== item.slug
              ? 'Changing the slug changes the public address; old links stop working.'
              : `/category/${slug || '…'}`
          }
        />
      </div>
      <Select
        label="Parent"
        value={parentId ?? ''}
        onChange={(e) => setParentId(e.target.value || null)}
        options={parentOptions}
        disabled={hasChildren}
        hint={hasChildren ? 'It has subcategories, so it stays top-level.' : undefined}
        error={errors.parentId}
      />
      <Textarea
        label="Short description"
        rows={2}
        maxLength={500}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        error={errors.description}
      />
      <Textarea
        label="SEO introduction"
        rows={3}
        maxLength={2000}
        value={seoIntro}
        onChange={(e) => setSeoIntro(e.target.value)}
        error={errors.seoIntro}
        hint="Shown at the top of the category page and read by search engines."
      />
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <SingleImageField
          label="Image"
          purpose="cms"
          value={image}
          onChange={setImage}
          error={errors.image ?? errors['image.url']}
        />
        <div className="flex flex-col gap-4">
          <Input
            label="Icon"
            maxLength={40}
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            error={errors.icon}
            placeholder="factory"
            hint="A lucide.dev icon name, used in menus."
          />
          <Switch
            label="Trending"
            description="Shown in “Trending categories” on the homepage."
            checked={isTrending}
            onChange={setTrending}
          />
          <Switch
            label="Active"
            description="Hidden categories disappear from menus and the seller picker."
            checked={isActive}
            onChange={setActive}
          />
        </div>
      </div>
      <SpecTemplateField value={specTemplate} onChange={setSpecs} error={errors.specTemplate} />
      <FormFooter pending={pending} formError={formError} onCancel={actions.cancel} />
    </form>
  );
}
