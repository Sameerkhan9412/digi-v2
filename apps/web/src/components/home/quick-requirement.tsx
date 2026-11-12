'use client';

import { createRequirementSchema } from '@digimart/shared';
import { Button, buttonClasses, Input, Select } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState } from 'react';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { requirementHref } from '@/lib/format';
import { unitOptions } from '@/lib/units';

export interface QuickViewer {
  name: string | null;
  email: string;
  phone: string | null;
}

/**
 * Homepage "Tell us what you need". Signed-in buyers with a name post straight away (live at
 * once); everyone else continues to the full form with these answers filled in.
 */
export function QuickRequirementForm({ viewer }: { viewer: QuickViewer | null }) {
  const router = useRouter();
  const [titleError, setTitleError] = useState<string | null>(null);
  const key = useRef('');
  const canPostDirectly = Boolean(viewer?.name);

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
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => {
      const value = form.get(name);
      return typeof value === 'string' ? value.trim() : '';
    };
    const product = read('product');
    if (product.length < 5) {
      setTitleError('Describe what you need in at least 5 characters');
      return;
    }
    setTitleError(null);
    const quantity = read('quantity');
    const unit = quantity ? read('unit') : '';

    if (!viewer || !canPostDirectly) {
      const contact = read('contact');
      router.push(
        `${requirementHref({ product, quantity, unit })}${contact ? `&contact=${encodeURIComponent(contact)}` : ''}`,
      );
      return;
    }
    const parsed = createRequirementSchema.safeParse({
      title: product,
      quantity: quantity || undefined,
      unit: unit || undefined,
      contactName: viewer.name,
      contactEmail: viewer.email,
      contactPhone: viewer.phone ?? undefined,
    });
    if (!parsed.success) {
      // Anything the quick form cannot fix goes to the full form.
      router.push(requirementHref({ product, quantity, unit }));
      return;
    }
    post.mutate(parsed.data);
  }

  if (post.data) {
    return (
      <div
        role="status"
        className="flex flex-col gap-3 rounded-card bg-surface p-5 shadow-neu-raised"
      >
        <CheckCircle2 aria-hidden="true" className="size-8 text-brand-strong" />
        <h2 className="text-lg font-semibold">Requirement posted</h2>
        <p className="text-sm text-teal">
          “{post.data.title}” is live. Suppliers will send quotes to your dashboard and email.
        </p>
        <Link
          href="/buyer/requirements"
          className={buttonClasses({ variant: 'primary', size: 'sm' })}
        >
          Track quotes
        </Link>
        <Link
          href={`/post-requirement?product=${encodeURIComponent(post.data.title)}`}
          className="text-center text-sm font-medium text-brand-strong hover:underline"
        >
          Add more details
        </Link>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-labelledby="quick-requirement"
      className="flex flex-col gap-3 rounded-card bg-surface p-5 shadow-neu-raised"
    >
      <h2 id="quick-requirement" className="text-lg font-semibold">
        Tell us what you need
      </h2>
      <p className="-mt-2 text-sm text-muted">Get quotes from verified suppliers in hours.</p>
      <Input
        label="Product or service"
        name="product"
        required
        maxLength={160}
        placeholder="e.g. Basmati rice 1121"
        error={titleError}
      />
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          label="Quantity"
          name="quantity"
          inputMode="decimal"
          maxLength={40}
          placeholder="500"
        />
        <Select label="Unit" name="unit" options={unitOptions()} defaultValue="Kg" />
      </div>
      {viewer ? (
        <p className="text-xs text-muted">
          Quotes go to <span className="font-medium text-navy">{viewer.email}</span>
        </p>
      ) : (
        <Input
          label="Email or mobile"
          name="contact"
          autoComplete="email"
          maxLength={120}
          placeholder="you@company.com"
        />
      )}
      {post.isError ? (
        <p role="alert" className="text-sm text-danger-strong">
          {errorMessage(post.error)}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="accent"
        fullWidth
        loading={post.isPending}
        loadingLabel="Posting requirement"
      >
        Post Requirement
      </Button>
    </form>
  );
}
