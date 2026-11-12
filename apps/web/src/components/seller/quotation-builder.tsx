'use client';

import {
  computeQuotation,
  createQuotationSchema,
  dateInIndia,
  formatINR,
  GST_RATES,
  LEAD_RULES,
  todayInIndia,
} from '@digimart/shared';
import { Button, IconButton, Input, Select, Textarea, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { unitOptions } from '@/lib/units';

export interface QuoteProductOption {
  id: string;
  name: string;
  unit: string | null;
  price: number | null;
}

interface Line {
  key: number;
  productId: string;
  name: string;
  quantity: string;
  unit: string;
  unitPrice: string;
}

const money = (value: number) => formatINR(value, { paise: true });
const parse = (value: string) => {
  const n = Number(value.replace(/[,\s₹]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Quotation builder: line items (from your catalogue or free text), GST, delivery, validity and
 * terms. Totals preview with the same paise arithmetic the API uses to store them.
 */
export function QuotationBuilder({
  target,
  products,
  initialLine,
}: {
  target: { enquiryId: string } | { requirementId: string };
  products: QuoteProductOption[];
  initialLine: {
    productId?: string;
    name: string;
    quantity?: string;
    unit?: string;
    unitPrice?: string;
  };
}) {
  const router = useRouter();
  const toast = useToast();
  const nextKey = useRef(2);
  const [lines, setLines] = useState<Line[]>([
    {
      key: 1,
      productId: initialLine.productId ?? '',
      name: initialLine.name,
      quantity: initialLine.quantity ?? '',
      unit: initialLine.unit ?? 'Piece',
      unitPrice: initialLine.unitPrice ?? '',
    },
  ]);
  const [gstPercent, setGstPercent] = useState('18');
  const [deliveryDays, setDeliveryDays] = useState('');
  const [validTill, setValidTill] = useState(() => dateInIndia(15));
  const [terms, setTerms] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const key = useRef('');

  const update = (lineKey: number, patch: Partial<Line>) =>
    setLines((rows) => rows.map((row) => (row.key === lineKey ? { ...row, ...patch } : row)));

  const pickProduct = (lineKey: number, productId: string) => {
    const product = products.find((p) => p.id === productId);
    update(lineKey, {
      productId,
      ...(product
        ? {
            name: product.name,
            unit: product.unit ?? 'Piece',
            unitPrice: product.price !== null ? String(product.price) : '',
          }
        : {}),
    });
  };

  const totals = computeQuotation(
    lines.map((line) => ({
      name: line.name,
      quantity: parse(line.quantity),
      unit: line.unit,
      unitPrice: parse(line.unitPrice),
    })),
    Number(gstPercent),
  );

  const send = useMutation({
    mutationFn: () => {
      const parsed = createQuotationSchema.safeParse({
        ...target,
        items: lines.map((line) => ({
          ...(line.productId ? { productId: line.productId } : {}),
          name: line.name.trim(),
          quantity: parse(line.quantity),
          unit: line.unit,
          unitPrice: parse(line.unitPrice),
        })),
        gstPercent: Number(gstPercent),
        deliveryDays: deliveryDays ? Math.round(Number(deliveryDays)) : undefined,
        validTill,
        terms: terms.trim() || undefined,
        message: message.trim() || undefined,
      });
      if (!parsed.success) {
        throw new ApiError(
          'VALIDATION_FAILED',
          'Please fix the highlighted fields.',
          400,
          parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        );
      }
      key.current ||= crypto.randomUUID();
      return unwrap(
        clientApi.POST('/api/v1/quotations', {
          body: parsed.data,
          headers: { 'idempotency-key': key.current },
        }),
      );
    },
    onSuccess: (quote) => {
      toast.show({
        title: 'Quotation sent',
        description: `${money(quote.total)} incl. GST. The buyer has been notified.`,
        variant: 'success',
      });
      // Every quote lives in a thread (buy-lead quotes open one), shown on the enquiry page.
      router.push(quote.enquiryId ? `/seller/enquiries/${quote.enquiryId}` : '/seller/quotations');
      router.refresh();
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors(error.fieldErrors());
    },
  });

  const lineError = (index: number, field: string) => errors[`items.${index}.${field}`];

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
      className="flex flex-col gap-6"
    >
      <section className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:p-6">
        <h2 className="text-lg font-semibold">Items</h2>
        <ol className="flex flex-col gap-4">
          {lines.map((line, index) => {
            const amount = totals.lines[index]?.amount ?? 0;
            return (
              <li
                key={line.key}
                className="grid gap-3 rounded-control p-4 shadow-neu-inset sm:grid-cols-6"
              >
                {products.length > 0 ? (
                  <Select
                    label="From your catalogue"
                    className="sm:col-span-3"
                    options={products.map((p) => ({ value: p.id, label: p.name }))}
                    placeholder="Custom item"
                    value={line.productId}
                    onChange={(e) => pickProduct(line.key, e.target.value)}
                  />
                ) : null}
                <Input
                  label="Item"
                  required
                  className={products.length > 0 ? 'sm:col-span-3' : 'sm:col-span-6'}
                  maxLength={160}
                  value={line.name}
                  onChange={(e) => update(line.key, { name: e.target.value })}
                  error={lineError(index, 'name')}
                />
                <Input
                  label="Quantity"
                  required
                  inputMode="decimal"
                  className="sm:col-span-2"
                  value={line.quantity}
                  onChange={(e) => update(line.key, { quantity: e.target.value })}
                  error={lineError(index, 'quantity')}
                />
                <Select
                  label="Unit"
                  className="sm:col-span-1"
                  options={unitOptions(line.unit)}
                  value={line.unit}
                  onChange={(e) => update(line.key, { unit: e.target.value })}
                />
                <Input
                  label="Unit price (₹)"
                  required
                  inputMode="decimal"
                  className="sm:col-span-2"
                  value={line.unitPrice}
                  onChange={(e) => update(line.key, { unitPrice: e.target.value })}
                  error={lineError(index, 'unitPrice')}
                />
                <div className="flex items-end justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-end">
                  <span className="text-sm">
                    <span className="sr-only">Line amount: </span>
                    <span className="font-semibold">{money(amount)}</span>
                  </span>
                  {lines.length > 1 ? (
                    <IconButton
                      label={`Remove item ${index + 1}`}
                      icon={<Trash2 />}
                      size="sm"
                      variant="ghost"
                      onClick={() => setLines((rows) => rows.filter((r) => r.key !== line.key))}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
        <Button
          size="sm"
          className="self-start"
          disabled={lines.length >= LEAD_RULES.QUOTATION_MAX_ITEMS}
          leftIcon={<Plus aria-hidden="true" className="size-4" />}
          onClick={() =>
            setLines((rows) => [
              ...rows,
              {
                key: nextKey.current++,
                productId: '',
                name: '',
                quantity: '',
                unit: rows[rows.length - 1]?.unit ?? 'Piece',
                unitPrice: '',
              },
            ])
          }
        >
          Add item
        </Button>
        {errors.items ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errors.items}
          </p>
        ) : null}
      </section>

      <section className="grid gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm sm:grid-cols-3 sm:p-6">
        <h2 className="text-lg font-semibold sm:col-span-3">Terms</h2>
        <Select
          label="GST"
          options={GST_RATES.map((rate) => ({ value: String(rate), label: `${rate}%` }))}
          value={gstPercent}
          onChange={(e) => setGstPercent(e.target.value)}
        />
        <Input
          label="Delivery (days)"
          inputMode="numeric"
          maxLength={3}
          value={deliveryDays}
          onChange={(e) => setDeliveryDays(e.target.value.replace(/\D/g, ''))}
          error={errors.deliveryDays}
        />
        <Input
          label="Valid till"
          type="date"
          required
          min={todayInIndia()}
          value={validTill}
          onChange={(e) => setValidTill(e.target.value)}
          error={errors.validTill}
        />
        <Textarea
          label="Payment and other terms"
          className="sm:col-span-3"
          rows={3}
          maxLength={2000}
          placeholder="e.g. 30% advance, balance before dispatch. Freight extra, ex-works Ahmedabad."
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
        />
        <Textarea
          label="Message to the buyer"
          className="sm:col-span-3"
          rows={3}
          maxLength={2000}
          placeholder="Thank the buyer and highlight what makes your offer stronger."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </section>

      <section
        aria-labelledby="totals"
        className="sticky bottom-20 z-10 flex flex-col gap-3 rounded-card bg-surface p-4 shadow-neu-raised sm:flex-row sm:items-center sm:justify-between lg:bottom-4"
      >
        <h2 id="totals" className="sr-only">
          Totals
        </h2>
        <dl className="grid grid-cols-3 gap-4 text-sm" aria-live="polite">
          <div>
            <dt className="text-muted">Subtotal</dt>
            <dd className="font-medium">{money(totals.subtotal)}</dd>
          </div>
          <div>
            <dt className="text-muted">GST {gstPercent}%</dt>
            <dd className="font-medium">{money(totals.gstAmount)}</dd>
          </div>
          <div>
            <dt className="text-muted">Total</dt>
            <dd className="font-heading text-lg font-semibold">{money(totals.total)}</dd>
          </div>
        </dl>
        <div className="flex flex-col items-end gap-1">
          <Button
            type="submit"
            variant="accent"
            loading={send.isPending}
            loadingLabel="Sending quotation"
          >
            Send quotation
          </Button>
          {send.isError ? (
            <p role="alert" className="text-sm text-danger-strong">
              {errorMessage(send.error)}
            </p>
          ) : null}
        </div>
      </section>
    </form>
  );
}
