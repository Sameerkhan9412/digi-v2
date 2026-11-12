'use client';

import { Button, type ButtonVariant, Modal } from '@digimart/ui';
import { CheckCircle2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { rupees } from '@/lib/billing-format';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';

/* Razorpay Checkout (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/) */
interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayInstance {
  open(): void;
  on(
    event: 'payment.failed',
    handler: (response: { error?: { description?: string } }) => void,
  ): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`);
    const script = existing ?? document.createElement('script');
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () =>
      reject(new Error('Could not load the payment window. Check your connection and try again.')),
    );
    if (!existing) {
      script.src = CHECKOUT_SRC;
      script.async = true;
      document.body.appendChild(script);
    }
  });
}

type Order = Awaited<ReturnType<typeof createOrder>>;
const createOrder = (kind: 'PLAN' | 'CREDIT_PACK', code: string) =>
  unwrap(clientApi.POST('/api/v1/payments/orders', { body: { kind, code } }));

type Stage =
  | { name: 'idle' }
  | { name: 'quoting' }
  | { name: 'review'; order: Order }
  | { name: 'paying'; order: Order }
  | { name: 'confirming'; order: Order }
  | { name: 'done'; order: Order; invoiceId: string | null }
  | { name: 'error'; message: string; fix?: { href: string; label: string } };

const dateText = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(iso)) : '';

/**
 * Buy a plan or a credit pack: shows the GST breakdown first, opens Razorpay Checkout, reports
 * the signed result to the API, then waits until the server confirms the payment with
 * Razorpay (ADR-0014). Nothing is granted on the browser's word.
 */
export function CheckoutButton({
  kind,
  code,
  label,
  variant = 'primary',
  fullWidth = false,
}: {
  kind: 'PLAN' | 'CREDIT_PACK';
  code: string;
  label: string;
  variant?: ButtonVariant;
  fullWidth?: boolean;
}) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ name: 'idle' });
  const cancelled = useRef(false);

  const fail = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'BILLING_ADDRESS_INVALID') {
      setStage({
        name: 'error',
        message: error.message,
        fix: { href: '/seller/profile', label: 'Update company profile' },
      });
    } else {
      setStage({ name: 'error', message: errorMessage(error) });
    }
  };

  const start = async () => {
    cancelled.current = false;
    setStage({ name: 'quoting' });
    try {
      setStage({ name: 'review', order: await createOrder(kind, code) });
    } catch (error) {
      fail(error);
    }
  };

  /** Polls until Razorpay's confirmation reaches our server (webhook or server-side check). */
  const confirm = async (order: Order) => {
    setStage({ name: 'confirming', order });
    for (let attempt = 0; attempt < 45 && !cancelled.current; attempt += 1) {
      try {
        const status = await unwrap(
          clientApi.GET('/api/v1/payments/{id}', { params: { path: { id: order.paymentId } } }),
        );
        if (status.status === 'PAID') {
          setStage({ name: 'done', order, invoiceId: status.invoiceId });
          router.refresh();
          return;
        }
        if (status.status === 'FAILED') {
          setStage({
            name: 'error',
            message: status.failureReason ?? 'The payment failed. No money was taken.',
          });
          return;
        }
      } catch {
        // Network blip: keep waiting.
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    if (!cancelled.current) {
      setStage({
        name: 'error',
        message:
          'We are still waiting for the bank to confirm. You will get an email as soon as it does; there is no need to pay again.',
        fix: { href: '/seller/billing?tab=payments', label: 'See payment status' },
      });
    }
  };

  const pay = async (order: Order) => {
    setStage({ name: 'paying', order });
    try {
      await loadCheckout();
    } catch (error) {
      fail(error);
      return;
    }
    const Razorpay = window.Razorpay;
    if (!Razorpay) {
      fail(new Error('The payment window could not start.'));
      return;
    }
    const checkout = new Razorpay({
      key: order.razorpayKeyId,
      order_id: order.razorpayOrderId,
      amount: order.amountPaise,
      currency: order.currency,
      name: 'Digimart 360',
      description: order.description,
      image: `${window.location.origin}/icon.png`,
      prefill: {
        name: order.prefill.name ?? undefined,
        email: order.prefill.email,
        contact: order.prefill.contact ?? undefined,
      },
      notes: { paymentId: order.paymentId },
      theme: { color: '#009A5E' },
      handler: (response: RazorpaySuccess) => {
        void unwrap(
          clientApi.POST('/api/v1/payments/{id}/verify', {
            params: { path: { id: order.paymentId } },
            body: {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            },
          }),
        )
          .then(() => confirm(order))
          .catch(fail);
      },
      modal: { ondismiss: () => setStage({ name: 'review', order }) },
    });
    checkout.on('payment.failed', (response) => {
      // Razorpay lets the buyer retry inside the window; only note it.
      console.warn('Payment attempt failed', response.error?.description);
    });
    checkout.open();
  };

  const close = () => {
    cancelled.current = true;
    setStage({ name: 'idle' });
  };

  const order = 'order' in stage ? stage.order : null;
  const quote = order?.quote;
  const open = stage.name !== 'idle' && stage.name !== 'quoting';

  return (
    <>
      <Button
        variant={variant}
        fullWidth={fullWidth}
        loading={stage.name === 'quoting'}
        loadingLabel="Preparing"
        onClick={() => void start()}
      >
        {label}
      </Button>
      <Modal
        open={open}
        onClose={close}
        title={
          stage.name === 'done'
            ? 'Payment received'
            : stage.name === 'error'
              ? 'Payment not completed'
              : 'Review and pay'
        }
        description={order?.description}
        footer={
          stage.name === 'review' && order ? (
            <>
              <Button onClick={close}>Cancel</Button>
              <Button variant="accent" onClick={() => void pay(order)}>
                Pay {rupees(order.amountPaise)}
              </Button>
            </>
          ) : stage.name === 'done' ? (
            <>
              <Link
                href="/seller/billing?tab=invoices"
                className="text-sm font-semibold text-brand-strong hover:underline"
              >
                View invoice
              </Link>
              <Button variant="primary" onClick={close}>
                Done
              </Button>
            </>
          ) : stage.name === 'error' ? (
            <>
              {stage.fix ? (
                <Link
                  href={stage.fix.href}
                  className="text-sm font-semibold text-brand-strong hover:underline"
                >
                  {stage.fix.label}
                </Link>
              ) : null}
              <Button onClick={close}>Close</Button>
            </>
          ) : null
        }
      >
        {stage.name === 'error' ? (
          <p role="alert" className="text-sm text-danger-strong">
            {stage.message}
          </p>
        ) : stage.name === 'done' ? (
          <p className="flex items-start gap-2 text-sm" role="status">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand-strong" />
            Thank you. {order?.description} is active and your GST invoice is on its way by email.
          </p>
        ) : stage.name === 'confirming' || stage.name === 'paying' ? (
          <p className="flex items-center gap-2 text-sm text-teal" role="status">
            <Loader2
              aria-hidden="true"
              className="size-5 animate-spin motion-reduce:animate-none"
            />
            {stage.name === 'paying'
              ? 'Complete the payment in the Razorpay window…'
              : 'Confirming your payment with the bank. This usually takes a few seconds…'}
          </p>
        ) : quote ? (
          <div className="text-sm">
            {quote.action === 'renew' || quote.action === 'upgrade' ? (
              <p className="pb-3 text-teal">
                {quote.action === 'renew'
                  ? `Renewal: starts ${dateText(quote.startsAt)} when your current term ends, and runs to ${dateText(quote.endsAt)}.`
                  : `Upgrade: starts today and runs to ${dateText(quote.endsAt)}. Your current plan's unused days are credited.`}
              </p>
            ) : null}
            <dl className="divide-y divide-edge/60">
              <Row label="Price" value={rupees(quote.listPricePaise)} />
              {quote.adjustmentPaise > 0 ? (
                <Row
                  label={`Credit for ${quote.unusedDays} unused days`}
                  value={`− ${rupees(quote.adjustmentPaise)}`}
                />
              ) : null}
              <Row label="Taxable value" value={rupees(quote.taxablePaise)} />
              {quote.igstPaise > 0 ? (
                <Row label="IGST 18%" value={rupees(quote.igstPaise)} />
              ) : (
                <>
                  <Row label="CGST 9%" value={rupees(quote.cgstPaise)} />
                  <Row label="SGST 9%" value={rupees(quote.sgstPaise)} />
                </>
              )}
              <Row label="Total" value={rupees(quote.totalPaise)} strong />
            </dl>
            <p className="pt-3 text-xs text-muted">
              Pay by UPI, card, net banking or wallet through Razorpay. A GST invoice for{' '}
              {order?.companyName} is emailed after payment. One-time payment; nothing renews
              automatically.
            </p>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className={strong ? 'font-semibold' : 'text-teal'}>{label}</dt>
      <dd className={strong ? 'font-heading text-lg font-semibold' : ''}>{value}</dd>
    </div>
  );
}
