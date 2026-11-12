'use client';

import { Button, Input, Select, Textarea } from '@digimart/ui';
import { CheckCircle2, Send } from 'lucide-react';
import { useActionState } from 'react';
import { sendSiteEnquiry, type SiteEnquiryState } from '@/lib/sites/actions';
import { unitOptions } from '@/lib/units';

/**
 * Enquiry form for seller sites. A server action, so it also works before JavaScript loads;
 * the enquiry lands in the seller's Digimart 360 inbox (source = website).
 */
export function SiteEnquiryForm({
  product,
  defaultUnit,
}: {
  product?: { id: string; name: string } | null;
  defaultUnit?: string | null;
}) {
  const [state, action, pending] = useActionState<SiteEnquiryState, FormData>(sendSiteEnquiry, {
    status: 'idle',
  });

  if (state.status === 'sent') {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-6 text-center">
        <CheckCircle2 aria-hidden="true" className="size-12 text-brand-strong" />
        <p className="font-heading text-xl font-semibold text-navy">
          Thank you, we have your enquiry
        </p>
        <p className="max-w-sm text-teal">
          We usually reply within one working day by email or phone.
        </p>
      </div>
    );
  }

  const value = (key: string) => state.values?.[key];
  const error = (key: string) => state.fieldErrors?.[key];

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {product ? (
        <>
          <input type="hidden" name="productId" value={product.id} />
          <p className="text-sm text-teal">
            Enquiry about <span className="font-semibold text-navy">{product.name}</span>
          </p>
        </>
      ) : null}
      {state.status === 'error' && state.message ? (
        <p
          role="alert"
          className="rounded-control border border-danger-strong/40 p-3 text-sm text-danger-strong"
        >
          {state.message}
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          name="name"
          label="Your name"
          autoComplete="name"
          required
          defaultValue={value('name')}
          error={error('name')}
        />
        <Input
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          required
          defaultValue={value('email')}
          error={error('email')}
        />
        <Input
          name="phone"
          type="tel"
          label="Mobile (optional)"
          autoComplete="tel"
          inputMode="tel"
          defaultValue={value('phone')}
          error={error('phone')}
        />
        <Input
          name="city"
          label="City (optional)"
          autoComplete="address-level2"
          defaultValue={value('city')}
          error={error('city')}
        />
        <Input
          name="quantity"
          label="Quantity (optional)"
          inputMode="decimal"
          defaultValue={value('quantity')}
          error={error('quantity')}
        />
        <Select
          name="unit"
          label="Unit"
          options={unitOptions(defaultUnit)}
          placeholder="Choose a unit"
          defaultValue={value('unit') ?? defaultUnit ?? ''}
          error={error('unit')}
        />
      </div>
      <Textarea
        name="message"
        label="Your requirement"
        required
        rows={5}
        placeholder="Quantity, specifications, delivery location and timeline"
        defaultValue={value('message')}
        error={error('message')}
      />
      {/* Spam trap: hidden from people and assistive technology. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <Button
        type="submit"
        variant="accent"
        loading={pending}
        leftIcon={<Send />}
        className="self-start"
      >
        Send enquiry
      </Button>
    </form>
  );
}
