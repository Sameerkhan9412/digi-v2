'use client';

import { Button, Input, Textarea, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';

/** Grant (positive) or remove (negative) lead credits, with a reason for the activity log. */
export function CreditsForm({ companyId }: { companyId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const value = Number.parseInt(amount, 10);

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.POST('/api/v1/admin/companies/{id}/credits', {
          params: { path: { id: companyId } },
          body: {
            amount: value,
            reason: reason.trim(),
            ...(expiresAt && value > 0
              ? { expiresAt: new Date(`${expiresAt}T23:59:59+05:30`).toISOString() }
              : {}),
          },
        }),
      ),
    onSuccess: (result) => {
      toast.show({
        title: `${value > 0 ? 'Granted' : 'Removed'} ${Math.abs(value)} credits`,
        description: `New balance: ${result.balance}`,
        variant: 'success',
      });
      setAmount('');
      setReason('');
      setExpiresAt('');
      router.refresh();
    },
    onError: (error) =>
      setErrors(
        error instanceof ApiError && error.details.length
          ? error.fieldErrors()
          : { form: errorMessage(error) },
      ),
  });

  const submit = () => {
    const next: Record<string, string> = {};
    if (!Number.isInteger(value) || value === 0)
      next.amount = 'Enter a whole number, e.g. 50 or -10';
    if (reason.trim().length < 5) next.reason = 'Write at least 5 characters';
    setErrors(next);
    if (Object.keys(next).length === 0) save.mutate();
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      noValidate
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="Credits (+ grant, − remove)"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={errors.amount}
          placeholder="50"
        />
        <Input
          label="Expires (optional)"
          type="date"
          value={expiresAt}
          disabled={value < 0}
          onChange={(e) => setExpiresAt(e.target.value)}
          error={errors.expiresAt}
        />
      </div>
      <Textarea
        label="Reason (kept in the activity log)"
        rows={2}
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={errors.reason}
      />
      {errors.form ? (
        <p role="alert" className="text-sm text-danger-strong">
          {errors.form}
        </p>
      ) : null}
      <Button type="submit" loading={save.isPending} loadingLabel="Saving">
        Adjust credits
      </Button>
    </form>
  );
}
