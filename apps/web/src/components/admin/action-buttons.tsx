'use client';

import { Button, type ButtonVariant, Modal, Textarea, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { ApiError, errorMessage } from '@/lib/client-api';

export interface AdminAction<K extends string = string> {
  key: K;
  label: string;
  variant?: ButtonVariant;
  /** Ask for a reason (or a note) in a dialog before running. */
  reason?: {
    title: string;
    description: string;
    label: string;
    /** Must the admin write something? (min 5 characters, like the API). */
    required: boolean;
    confirmLabel: string;
  };
  /** Shown in the toast after success. */
  done: string;
}

/**
 * A row of moderation buttons. Actions with a `reason` open a dialog first; the rest run at
 * once. On success the page re-renders from the server (`router.refresh()`).
 */
export function ActionButtons<K extends string>({
  actions,
  run,
  size = 'md',
}: {
  actions: AdminAction<K>[];
  run: (key: K, reason: string | undefined) => Promise<unknown>;
  size?: 'sm' | 'md';
}) {
  const router = useRouter();
  const toast = useToast();
  const reasonId = useId();
  const [open, setOpen] = useState<AdminAction<K> | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: ({ action, text }: { action: AdminAction<K>; text?: string }) =>
      run(action.key, text),
    onSuccess: (_data, { action }) => {
      setOpen(null);
      setReason('');
      toast.show({ title: action.done, variant: 'success' });
      router.refresh();
    },
    onError: (cause, { action }) => {
      const message =
        cause instanceof ApiError
          ? (cause.fieldErrors().reason ?? cause.message)
          : errorMessage(cause);
      if (action.reason) setError(message);
      else toast.show({ title: message, variant: 'error' });
    },
  });

  const start = (action: AdminAction<K>) => {
    setError(null);
    if (action.reason) setOpen(action);
    else mutation.mutate({ action });
  };

  const confirm = () => {
    if (!open) return;
    const text = reason.trim();
    if (open.reason?.required && text.length < 5) {
      setError('Write at least 5 characters.');
      return;
    }
    mutation.mutate({ action: open, text: text || undefined });
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            key={action.key}
            size={size}
            variant={action.variant ?? 'neutral'}
            onClick={() => start(action)}
            loading={mutation.isPending && mutation.variables?.action.key === action.key && !open}
            loadingLabel="Working"
            disabled={mutation.isPending}
          >
            {action.label}
          </Button>
        ))}
      </div>
      <Modal
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.reason?.title ?? ''}
        description={open?.reason?.description}
        footer={
          <>
            <Button onClick={() => setOpen(null)}>Cancel</Button>
            <Button
              variant={open?.variant === 'danger' ? 'danger' : 'primary'}
              loading={mutation.isPending}
              loadingLabel="Saving"
              onClick={confirm}
            >
              {open?.reason?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        <Textarea
          id={reasonId}
          label={open?.reason?.label ?? 'Reason'}
          required={open?.reason?.required}
          value={reason}
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
          error={error}
          rows={3}
        />
      </Modal>
    </>
  );
}
