'use client';

import { createEnquirySchema } from '@digimart/shared';
import {
  Button,
  type ButtonProps,
  buttonClasses,
  Input,
  Modal,
  Select,
  Textarea,
} from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, MessageSquare, Send } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useRef, useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { unitOptions } from '@/lib/units';

export interface EnquiryTarget {
  /** Exactly one of productId / companySlug. */
  productId?: string;
  companySlug?: string;
  /** What the buyer is asking about (product or company name). */
  subject: string;
  companyName: string;
  defaultUnit?: string | null;
}

export interface EnquiryViewer {
  name: string | null;
  email: string;
  phone: string | null;
}

export interface SimilarSupplier {
  name: string;
  href: string;
  meta?: string;
}

interface EnquiryButtonProps {
  target: EnquiryTarget;
  viewer: EnquiryViewer | null;
  label?: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  fullWidth?: boolean;
  /** Open on mount (e.g. `?enquire=1` from a product card's "Get Best Price"). */
  defaultOpen?: boolean;
  /** Shown after sending: more suppliers to ask, and a pre-filled requirement form. */
  similar?: SimilarSupplier[];
  requirementHref: string;
}

/** "Get Best Price" / "Send enquiry" button that opens the enquiry modal. */
export function EnquiryButton({
  label = 'Get Best Price',
  variant = 'accent',
  size = 'lg',
  fullWidth,
  defaultOpen = false,
  ...props
}: EnquiryButtonProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        fullWidth={fullWidth}
        onClick={() => setOpen(true)}
        leftIcon={<Send aria-hidden="true" className="size-4" />}
      >
        {label}
      </Button>
      <EnquiryDialog {...props} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

type Fields = Record<string, string>;

function EnquiryDialog({
  target,
  viewer,
  similar = [],
  requirementHref,
  open,
  onClose,
}: Omit<EnquiryButtonProps, 'label' | 'variant' | 'size' | 'fullWidth' | 'defaultOpen'> & {
  open: boolean;
  onClose: () => void;
}) {
  const [errors, setErrors] = useState<Fields>({});
  // One key per opened form: a double click or a network retry never sends two enquiries.
  const key = useRef<string>('');

  const send = useMutation({
    mutationFn: (body: ReturnType<typeof createEnquirySchema.parse>) => {
      key.current ||= crypto.randomUUID();
      return unwrap(
        clientApi.POST('/api/v1/enquiries', {
          body,
          headers: { 'idempotency-key': key.current },
        }),
      );
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors(error.fieldErrors());
    },
  });

  const close = () => {
    onClose();
    if (send.isSuccess) {
      send.reset();
      key.current = '';
    }
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => {
      const raw = form.get(name);
      return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
    };
    const parsed = createEnquirySchema.safeParse({
      ...(target.productId ? { productId: target.productId } : { companySlug: target.companySlug }),
      quantity: value('quantity'),
      unit: value('quantity') ? value('unit') : undefined,
      message: value('message') ?? '',
      name: value('name') ?? viewer?.name ?? '',
      email: viewer?.email ?? value('email') ?? '',
      phone: value('phone'),
      city: value('city'),
      website: typeof form.get('website') === 'string' ? (form.get('website') as string) : '',
    });
    if (!parsed.success) {
      const next: Fields = {};
      for (const issue of parsed.error.issues) next[issue.path.join('.')] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    send.mutate(parsed.data);
  }

  const sent = send.data;
  return (
    <Modal
      open={open}
      onClose={close}
      title={sent ? 'Enquiry sent' : 'Get the best price'}
      description={sent ? undefined : `${target.subject} · ${target.companyName}`}
      size="md"
    >
      {sent ? (
        <div className="flex flex-col gap-5" role="status">
          <div className="flex items-start gap-3">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-brand-strong" />
            <div>
              <p className="font-semibold">
                {sent.company.name} has your enquiry
                {sent.product ? ` for ${sent.product.name}` : ''}.
              </p>
              <p className="mt-1 text-sm text-muted">
                They have been notified by email. Most suppliers reply within a day.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            {viewer ? (
              <Link
                href={`/messages/${sent.threadId}`}
                className={buttonClasses({ variant: 'primary', size: 'sm' })}
              >
                <MessageSquare aria-hidden="true" className="size-4" />
                Open conversation
              </Link>
            ) : (
              <Link
                href={`/login?callbackUrl=${encodeURIComponent('/buyer/enquiries')}`}
                className={buttonClasses({ variant: 'primary', size: 'sm' })}
              >
                Sign in to track replies
              </Link>
            )}
            <Link href={requirementHref} className={buttonClasses({ size: 'sm' })}>
              Get quotes from more suppliers
            </Link>
          </div>
          {similar.length > 0 ? (
            <section aria-labelledby="similar-suppliers">
              <h3 id="similar-suppliers" className="text-sm font-semibold text-teal">
                Similar suppliers you can also ask
              </h3>
              <ul className="mt-2 flex flex-col gap-2">
                {similar.map((supplier) => (
                  <li key={supplier.href}>
                    <Link
                      href={supplier.href}
                      className="flex items-center justify-between gap-3 rounded-control p-3 shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
                    >
                      <span className="font-medium">{supplier.name}</span>
                      {supplier.meta ? (
                        <span className="text-sm text-muted">{supplier.meta}</span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-[1fr_8rem] gap-3">
            <Input
              label="Quantity"
              name="quantity"
              inputMode="decimal"
              maxLength={40}
              placeholder="e.g. 500"
              error={errors.quantity}
            />
            <Select
              label="Unit"
              name="unit"
              options={unitOptions(target.defaultUnit)}
              defaultValue={target.defaultUnit ?? 'Piece'}
            />
          </div>
          <Textarea
            label="Requirement details"
            name="message"
            required
            rows={4}
            maxLength={2000}
            defaultValue={`Hi, I am interested in ${target.subject}. Please share your best price, minimum order and delivery time.`}
            error={errors.message}
          />
          {viewer ? (
            <>
              {viewer.name ? null : (
                <Input label="Your name" name="name" required maxLength={80} error={errors.name} />
              )}
              <p className="text-sm text-muted">
                Sending as <span className="font-medium text-navy">{viewer.name ?? 'you'}</span> (
                {viewer.email}). Replies arrive in Messages and by email.
              </p>
              <Input
                label="Mobile (optional)"
                name="phone"
                type="tel"
                autoComplete="tel"
                defaultValue={viewer.phone ?? ''}
                error={errors.phone}
              />
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Your name"
                name="name"
                required
                autoComplete="name"
                maxLength={80}
                error={errors.name}
              />
              <Input
                label="Email"
                name="email"
                type="email"
                required
                autoComplete="email"
                error={errors.email}
              />
              <Input
                label="Mobile (optional)"
                name="phone"
                type="tel"
                autoComplete="tel"
                error={errors.phone}
              />
              <Input
                label="City (optional)"
                name="city"
                autoComplete="address-level2"
                maxLength={80}
              />
            </div>
          )}
          {/* Spam trap: hidden from people and assistive technology, filled by bots. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
            <label>
              Website
              <input type="text" name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          {send.isError && Object.keys(errors).length === 0 ? (
            <p role="alert" className="text-sm text-danger-strong">
              {errorMessage(send.error)}
            </p>
          ) : null}
          <Button
            type="submit"
            variant="accent"
            fullWidth
            loading={send.isPending}
            loadingLabel="Sending enquiry"
          >
            Send enquiry
          </Button>
          <p className="text-center text-xs text-muted">
            Your details are shared only with this supplier.
          </p>
        </form>
      )}
    </Modal>
  );
}
