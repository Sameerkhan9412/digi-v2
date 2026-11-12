'use client';

import { createProductSchema, SELLER_RULES, updateProductSchema } from '@digimart/shared';
import { Button, IconButton, Input, Select, Switch, Textarea, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState } from 'react';
import { ImageUploader, type ImageValue } from '@/components/media/image-uploader';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import type { SellerCategoryOption, SellerProductDetail } from '@/lib/seller';
import { unitOptions } from '@/lib/units';

interface SpecRow {
  key: number;
  label: string;
  value: string;
}

type Errors = Record<string, string>;

const num = (value: string) => {
  const clean = value.replace(/[,\s₹]/g, '');
  return clean ? Number(clean) : null;
};

/**
 * Add or edit a product: name, category, images (upload + reorder), price, MOQ and dynamic
 * specification rows with suggestions from the category's template. Save as draft or publish.
 */
export function ProductForm({
  categories,
  product,
}: {
  categories: SellerCategoryOption[];
  product?: SellerProductDetail;
}) {
  const router = useRouter();
  const toast = useToast();
  const labelsId = useId();
  const nextKey = useRef(1);
  const newKey = () => nextKey.current++;

  const [name, setName] = useState(product?.name ?? '');
  const [isService, setIsService] = useState(product?.isService ?? false);
  const [categoryId, setCategoryId] = useState(product?.category.id ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [priceMin, setPriceMin] = useState(product?.priceMin?.toString() ?? '');
  const [priceMax, setPriceMax] = useState(product?.priceMax?.toString() ?? '');
  const [priceUnit, setPriceUnit] = useState(product?.priceUnit ?? 'Piece');
  const [moq, setMoq] = useState(product?.moq?.toString() ?? '');
  const [moqUnit, setMoqUnit] = useState(product?.moqUnit ?? product?.priceUnit ?? 'Piece');
  const [brand, setBrand] = useState(product?.brand ?? '');
  const [images, setImages] = useState<ImageValue[]>(
    () =>
      product?.images.map((image) => ({
        url: image.url,
        // Older images may lack a public id; the URL keeps them unique and is accepted as-is.
        publicId: image.publicId ?? image.url,
        alt: image.alt,
      })) ?? [],
  );
  const [specs, setSpecs] = useState<SpecRow[]>(
    () => product?.specs.map((spec) => ({ key: newKey(), ...spec })) ?? [],
  );
  const [errors, setErrors] = useState<Errors>({});
  // Keys of the spec rows actually sent, so `specs.<i>.<field>` errors map back to rows.
  const submittedSpecKeys = useRef<number[]>([]);

  const category = categories.find((c) => c.id === categoryId);
  const usedLabels = new Set(specs.map((s) => s.label.trim().toLowerCase()));
  const suggestions = (category?.specTemplate ?? []).filter(
    (label) => !usedLabels.has(label.toLowerCase()),
  );
  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        value: c.id,
        label: c.parent ? `${c.parent.name} › ${c.name}` : c.name,
      })),
    [categories],
  );

  const addSpec = (label = '') => {
    if (specs.length >= SELLER_RULES.MAX_PRODUCT_SPECS) return;
    setSpecs((rows) => [...rows, { key: newKey(), label, value: '' }]);
  };
  const updateSpec = (key: number, field: 'label' | 'value', value: string) =>
    setSpecs((rows) => rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)));

  const filledSpecs = () => specs.filter((row) => row.label.trim() || row.value.trim());

  function payload(publish: boolean | undefined) {
    submittedSpecKeys.current = filledSpecs().map((row) => row.key);
    return {
      name: name.trim(),
      isService,
      categoryId,
      description: description.trim() || null,
      priceMin: num(priceMin),
      priceMax: num(priceMax),
      priceUnit: num(priceMin) !== null || num(priceMax) !== null ? priceUnit : null,
      moq: moq ? Math.round(Number(moq)) : null,
      moqUnit: moq ? moqUnit : null,
      brand: brand.trim() || null,
      images: images.map((image) => ({
        url: image.url,
        publicId: image.publicId,
        alt: image.alt ?? null,
      })),
      // Rows left completely empty are ignored; half-filled rows are reported.
      specs: filledSpecs().map((row) => ({ label: row.label.trim(), value: row.value.trim() })),
      ...(publish === undefined ? {} : { publish }),
    };
  }

  const save = useMutation({
    mutationFn: async ({ publish }: { publish: boolean | undefined }) => {
      const schema = product ? updateProductSchema : createProductSchema;
      const parsed = schema.safeParse(payload(publish));
      if (!parsed.success) {
        throw new ApiError(
          'VALIDATION_FAILED',
          'Please fix the highlighted fields.',
          400,
          parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        );
      }
      return product
        ? unwrap(
            clientApi.PATCH('/api/v1/seller/products/{id}', {
              params: { path: { id: product.id } },
              body: parsed.data,
            }),
          )
        : unwrap(
            clientApi.POST('/api/v1/seller/products', {
              body: parsed.data as ReturnType<typeof createProductSchema.parse>,
            }),
          );
    },
    onSuccess: (saved) => {
      setErrors({});
      const live = saved.status === 'ACTIVE';
      toast.show({
        title:
          saved.status === 'DRAFT'
            ? 'Saved as draft'
            : saved.status === 'PENDING'
              ? 'Sent for review'
              : live && product?.status === 'ACTIVE'
                ? 'Changes saved'
                : 'Product published',
        variant: 'success',
      });
      if (product) router.refresh();
      else router.push(`/seller/products/${saved.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        const mapped: Errors = {};
        for (const [path, message] of Object.entries(error.fieldErrors())) {
          const match = /^specs\.(\d+)\.(label|value)$/.exec(path);
          const key = match ? submittedSpecKeys.current[Number(match[1])] : undefined;
          mapped[match && key !== undefined ? `spec-${key}.${match[2]}` : path] = message;
        }
        setErrors(mapped);
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
      }
    },
  });

  const status = product?.status;
  const run = (publish: boolean | undefined) => save.mutate({ publish });
  const specError = (key: number, field: 'label' | 'value') => errors[`spec-${key}.${field}`];
  const visibleSpecs = filledSpecs();

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        run(status === 'ACTIVE' || status === 'PENDING' ? undefined : true);
      }}
      className="flex flex-col gap-6"
    >
      {product?.rejectionReason && status !== 'ACTIVE' ? (
        <p role="note" className="rounded-card p-4 text-sm text-danger-strong shadow-neu-inset">
          Rejected by our review team: {product.rejectionReason} Fix it and resubmit.
        </p>
      ) : null}

      <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
        <h2 className="text-lg font-semibold">Basics</h2>
        <Input
          label={isService ? 'Service name' : 'Product name'}
          required
          maxLength={140}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          placeholder="e.g. HDPE Granules, Blow Moulding Grade"
        />
        <Switch
          label="This is a service"
          description="For installation, repairs, logistics, consulting and similar listings."
          checked={isService}
          onChange={setIsService}
        />
        <Select
          label="Category"
          required
          options={categoryOptions}
          placeholder="Choose a subcategory"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          error={errors.categoryId}
          hint="Buyers browse and buy leads are matched by category."
        />
        <Input
          label="Brand (optional)"
          maxLength={80}
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          error={errors.brand}
        />
      </section>

      <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
        <h2 className="text-lg font-semibold">Photos</h2>
        <ImageUploader
          value={images}
          onChange={setImages}
          max={SELLER_RULES.MAX_PRODUCT_IMAGES}
          error={errors.images}
        />
      </section>

      <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
        <h2 className="text-lg font-semibold">Price and order quantity</h2>
        <p className="-mt-2 text-sm text-muted">
          Leave the price empty to show “Ask for price”. Use a range when it depends on quantity.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Price from (₹)"
            inputMode="decimal"
            value={priceMin}
            onChange={(e) => setPriceMin(e.target.value)}
            error={errors.priceMin}
          />
          <Input
            label="Price up to (₹)"
            inputMode="decimal"
            value={priceMax}
            onChange={(e) => setPriceMax(e.target.value)}
            error={errors.priceMax}
          />
          <Select
            label="Per"
            options={unitOptions(priceUnit)}
            value={priceUnit}
            onChange={(e) => setPriceUnit(e.target.value)}
          />
          <Input
            label="Minimum order (optional)"
            inputMode="numeric"
            value={moq}
            onChange={(e) => setMoq(e.target.value.replace(/\D/g, ''))}
            error={errors.moq}
          />
          <Select
            label="Order unit"
            options={unitOptions(moqUnit)}
            value={moqUnit}
            onChange={(e) => setMoqUnit(e.target.value)}
          />
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-semibold">Specifications</h2>
          <span className="text-xs text-muted">
            {visibleSpecs.length} of {SELLER_RULES.MAX_PRODUCT_SPECS}
          </span>
        </div>
        {suggestions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Suggested for {category?.name}:</span>
            {suggestions.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => addSpec(label)}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm text-teal shadow-neu-raised-sm hover:shadow-neu-raised"
              >
                <Plus aria-hidden="true" className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
        ) : null}
        <datalist id={labelsId}>
          {(category?.specTemplate ?? []).map((label) => (
            <option key={label} value={label} />
          ))}
        </datalist>
        {specs.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {specs.map((row, index) => (
              <li key={row.key} className="grid grid-cols-[1fr_1.5fr_auto] items-start gap-2">
                <Input
                  label={`Specification ${index + 1} label`}
                  hideLabel
                  placeholder="Label, e.g. Material"
                  list={labelsId}
                  maxLength={60}
                  value={row.label}
                  onChange={(e) => updateSpec(row.key, 'label', e.target.value)}
                  error={specError(row.key, 'label')}
                />
                <Input
                  label={`Specification ${index + 1} value`}
                  hideLabel
                  placeholder="Value, e.g. Stainless steel 304"
                  maxLength={200}
                  value={row.value}
                  onChange={(e) => updateSpec(row.key, 'value', e.target.value)}
                  error={specError(row.key, 'value')}
                />
                <IconButton
                  label={`Remove specification ${index + 1}`}
                  icon={<Trash2 />}
                  variant="ghost"
                  onClick={() => setSpecs((rows) => rows.filter((r) => r.key !== row.key))}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            Add label/value rows such as Material, Size or Capacity. Buyers compare these.
          </p>
        )}
        <Button
          size="sm"
          className="self-start"
          leftIcon={<Plus aria-hidden="true" className="size-4" />}
          disabled={specs.length >= SELLER_RULES.MAX_PRODUCT_SPECS}
          onClick={() => addSpec()}
        >
          Add specification
        </Button>
        {errors.specs ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errors.specs}
          </p>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
        <h2 className="text-lg font-semibold">Description</h2>
        <Textarea
          label="Description"
          hideLabel
          rows={8}
          maxLength={8000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          error={errors.description}
          hint="Plain text. Use blank lines between paragraphs and “- ” for lists."
        />
      </section>

      {save.isError && !(save.error instanceof ApiError && save.error.details.length) ? (
        <p role="alert" className="text-sm text-danger-strong">
          {errorMessage(save.error)}
        </p>
      ) : save.isError ? (
        <p role="alert" className="text-sm text-danger-strong">
          Please fix the highlighted fields.
        </p>
      ) : null}

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-3 shadow-neu-raised lg:bottom-4">
        <span className="flex items-center gap-2 text-sm text-muted">
          {status ? <StatusBadge kind="product" status={status} /> : 'New product'}
        </span>
        <span className="flex flex-wrap gap-2">
          {status === 'ACTIVE' ? (
            <>
              <Button disabled={save.isPending} onClick={() => run(false)}>
                Unpublish
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={save.isPending}
                loadingLabel="Saving"
              >
                Save changes
              </Button>
            </>
          ) : status === 'PENDING' ? (
            <Button type="submit" variant="primary" loading={save.isPending} loadingLabel="Saving">
              Save changes
            </Button>
          ) : (
            <>
              <Button disabled={save.isPending} onClick={() => run(false)}>
                Save as draft
              </Button>
              <Button
                type="submit"
                variant="accent"
                loading={save.isPending}
                loadingLabel="Publishing"
              >
                {product?.rejectionReason ? 'Resubmit for review' : 'Publish'}
              </Button>
            </>
          )}
        </span>
      </div>
    </form>
  );
}
