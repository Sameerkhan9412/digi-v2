'use client';

import { Button, Input, Modal, Textarea, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { rupees } from '@/lib/billing-format';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';

/**
 * Refund through Razorpay. Full refunds revoke what was bought (plan term or unspent pack
 * credits); partial refunds are goodwill and revoke nothing (ADR-0014).
 */
export function RefundDialog({
  paymentId,
  refundablePaise,
  kind,
  firstRefund,
}: {
  paymentId: string;
  refundablePaise: number;
  kind: 'PLAN' | 'CREDIT_PACK';
  /** No earlier refunds: only then can a refund be "full". */
  firstRefund: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(refundablePaise / 100));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const paise = Math.round(Number(amount.replace(/,/g, '')) * 100);
  const full = firstRefund && paise === refundablePaise;

  const refund = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.POST('/api/v1/admin/payments/{id}/refund', {
          params: { path: { id: paymentId } },
          body: { reason: reason.trim(), ...(full ? {} : { amountPaise: paise }) },
        }),
      ),
    onSuccess: (payment) => {
      setOpen(false);
      toast.show({
        title:
          payment.status === 'PAID'
            ? 'Refund requested; Razorpay will confirm shortly'
            : 'Refund processed and credit note issued',
        variant: 'success',
      });
      router.refresh();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.details.length) setErrors(error.fieldErrors());
      else setErrors({ form: errorMessage(error) });
    },
  });

  const submit = () => {
    const next: Record<string, string> = {};
    if (!Number.isFinite(paise) || paise < 100 || paise > refundablePaise) {
      next.amountPaise = `Enter between ₹1 and ${rupees(refundablePaise)}`;
    }
    if (reason.trim().length < 5) next.reason = 'Write at least 5 characters';
    setErrors(next);
    if (Object.keys(next).length === 0) refund.mutate();
  };

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Refund
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Refund this payment?"
        description={`Up to ${rupees(refundablePaise)} can be refunded. Money reaches the buyer in 5–7 working days.`}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              loading={refund.isPending}
              loadingLabel="Refunding"
              onClick={submit}
            >
              Refund {Number.isFinite(paise) && paise > 0 ? rupees(paise) : ''}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Amount (₹, including GST)"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={errors.amountPaise}
          />
          <p className="rounded-control p-3 text-sm shadow-neu-inset">
            {full
              ? kind === 'PLAN'
                ? 'Full refund: the plan ends now and its unused lead credits are removed.'
                : 'Full refund: the pack’s unused credits are removed (credits already spent stay spent).'
              : 'Partial refund: the seller keeps the plan or credits.'}{' '}
            A GST credit note is issued and emailed.
          </p>
          <Textarea
            label="Reason (kept in the activity log)"
            required
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={errors.reason}
          />
          {errors.form ? (
            <p role="alert" className="text-sm text-danger-strong">
              {errors.form}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
