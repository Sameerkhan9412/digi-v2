'use client';

import { createRequirementSchema } from '@digimart/shared';
import { Button, buttonClasses, Input, Select, Textarea } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Clock } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useRef, useState } from 'react';
import { type UploadedFile, AttachmentPicker } from '@/components/media/attachment-picker';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { unitOptions } from '@/lib/units';

export const TIMELINES = [
  'Immediately',
  'Within a week',
  'Within a month',
  'In 1–3 months',
  'Just exploring',
];

export interface RequirementDefaults {
  title?: string;
  category?: string;
  quantity?: string;
  unit?: string;
  email?: string;
  phone?: string;
}

export interface RequirementViewer {
  name: string | null;
  email: string;
  phone: string | null;
}

type Fields = Record<string, string>;

/** The full "Post Requirement" form. Signed-in buyers' requirements go live at once. */
export function RequirementForm({
  categories,
  defaults,
  viewer,
  loginHref,
}: {
  categories: { value: string; label: string }[];
  defaults: RequirementDefaults;
  viewer: RequirementViewer | null;
  loginHref: string;
}) {
  const [errors, setErrors] = useState<Fields>({});
  const [attachments, setAttachments] = useState<UploadedFile[]>([]);
  const key = useRef('');

  const post = useMutation({
    mutationFn: (body: ReturnType<typeof createRequirementSchema.parse>) => {
      key.current ||= crypto.randomUUID();
      return unwrap(
        clientApi.POST('/api/v1/requirements', {
          body,
          headers: { 'idempotency-key': key.current },
        }),
      );
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors(error.fieldErrors());
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => {
      const raw = form.get(name);
      return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
    };
    const budget = value('budget')?.replace(/[,\s₹]/g, '');
    const parsed = createRequirementSchema.safeParse({
      title: value('title') ?? '',
      category: value('category'),
      description: value('description'),
      quantity: value('quantity'),
      unit: value('quantity') ? value('unit') : undefined,
      budget: budget ? Number(budget) : undefined,
      city: value('city'),
      state: value('state'),
      timeline: value('timeline'),
      attachments,
      contactName: value('contactName') ?? '',
      contactEmail: viewer?.email ?? value('contactEmail') ?? '',
      contactPhone: value('contactPhone'),
      website: (form.get('website') as string | null) ?? '',
    });
    if (!parsed.success) {
      const next: Fields = {};
      for (const issue of parsed.error.issues) next[issue.path.join('.')] ??= issue.message;
      setErrors(next);
      // Move focus to the first invalid field for keyboard and screen-reader users.
      const first = Object.keys(next)[0];
      if (first) event.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setErrors({});
    post.mutate(parsed.data);
  }

  const created = post.data;
  if (created) {
    const live = created.status === 'OPEN';
    return (
      <div
        role="status"
        className="flex flex-col items-start gap-4 rounded-card bg-surface p-6 shadow-neu-raised"
      >
        {live ? (
          <CheckCircle2 aria-hidden="true" className="size-10 text-brand-strong" />
        ) : (
          <Clock aria-hidden="true" className="size-10 text-teal" />
        )}
        <h2 className="text-xl font-semibold">
          {live ? 'Your requirement is live' : 'Requirement received'}
        </h2>
        <p className="max-w-prose text-teal">
          {live
            ? `“${created.title}” is now visible to suppliers in this category. Quotations will appear in your dashboard and you will get an email for each one.`
            : `We will check “${created.title}” shortly and share it with matching suppliers. Their quotations will reach you by email.`}
        </p>
        <div className="flex flex-wrap gap-3">
          {viewer ? (
            <Link href="/buyer/requirements" className={buttonClasses({ variant: 'primary' })}>
              View my requirements
            </Link>
          ) : (
            <Link href={loginHref} className={buttonClasses({ variant: 'primary' })}>
              Sign in to track quotes
            </Link>
          )}
          <Link href="/search" className={buttonClasses()}>
            Browse suppliers
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-6 rounded-card bg-surface p-5 shadow-neu-raised sm:p-7"
    >
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-semibold">What do you need?</legend>
        <Input
          label="Product or service"
          name="title"
          required
          maxLength={160}
          defaultValue={defaults.title}
          placeholder="e.g. 1121 basmati rice, sortexed, 25 kg bags"
          error={errors.title}
        />
        <Select
          label="Category"
          name="category"
          options={categories}
          placeholder="Choose a category (recommended)"
          defaultValue={defaults.category ?? ''}
          hint="Suppliers in this category are notified first."
          error={errors.category}
        />
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem_1fr]">
          <Input
            label="Quantity"
            name="quantity"
            inputMode="decimal"
            maxLength={40}
            defaultValue={defaults.quantity}
            placeholder="500"
            error={errors.quantity}
          />
          <Select
            label="Unit"
            name="unit"
            options={unitOptions(defaults.unit)}
            defaultValue={defaults.unit ?? 'Kg'}
          />
          <Input
            label="Budget (₹, optional)"
            name="budget"
            inputMode="numeric"
            placeholder="2,50,000"
            error={errors.budget}
          />
        </div>
        <Textarea
          label="Details"
          name="description"
          rows={5}
          maxLength={4000}
          hint="Grade, size, packaging, certifications and anything else suppliers should know."
          error={errors.description}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Delivery city"
            name="city"
            maxLength={80}
            autoComplete="address-level2"
            error={errors.city}
          />
          <Input
            label="State"
            name="state"
            maxLength={80}
            autoComplete="address-level1"
            error={errors.state}
          />
          <Select
            label="Timeline"
            name="timeline"
            options={TIMELINES.map((t) => ({ value: t, label: t }))}
            placeholder="When do you need it?"
            defaultValue=""
          />
        </div>
        {viewer ? (
          <AttachmentPicker value={attachments} onChange={setAttachments} />
        ) : (
          <p className="text-sm text-muted">
            Have drawings or specifications?{' '}
            <Link href={loginHref} className="font-medium text-brand-strong underline">
              Sign in
            </Link>{' '}
            to attach files.
          </p>
        )}
        {errors.attachments ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errors.attachments}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-semibold">Your contact details</legend>
        <p className="-mt-2 text-sm text-muted">
          Shared only with suppliers who respond to your requirement.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Your name"
            name="contactName"
            required
            maxLength={80}
            autoComplete="name"
            defaultValue={viewer?.name ?? ''}
            error={errors.contactName}
          />
          {viewer ? (
            <Input
              label="Email"
              name="contactEmail"
              type="email"
              value={viewer.email}
              readOnly
              hint="Your account email. Quotes are sent here."
            />
          ) : (
            <Input
              label="Email"
              name="contactEmail"
              type="email"
              required
              autoComplete="email"
              defaultValue={defaults.email}
              error={errors.contactEmail}
            />
          )}
          <Input
            label="Mobile (optional)"
            name="contactPhone"
            type="tel"
            autoComplete="tel"
            defaultValue={viewer?.phone ?? defaults.phone ?? ''}
            error={errors.contactPhone}
          />
        </div>
      </fieldset>

      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {post.isError && Object.keys(errors).length === 0 ? (
        <p role="alert" className="text-sm text-danger-strong">
          {errorMessage(post.error)}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          {viewer
            ? 'Your requirement goes live as soon as you post it.'
            : 'Guest requirements are checked by our team before suppliers see them.'}
        </p>
        <Button
          type="submit"
          variant="accent"
          size="lg"
          loading={post.isPending}
          loadingLabel="Posting requirement"
        >
          Post Requirement
        </Button>
      </div>
    </form>
  );
}
