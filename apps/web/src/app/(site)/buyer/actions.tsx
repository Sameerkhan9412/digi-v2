'use client';

import { formatINR } from '@digimart/shared';
import { Button, Modal, useToast } from '@digimart/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { queryKeys } from '@/lib/queries';

/** Close an open (or in-review) requirement: suppliers stop seeing it. */
export function CloseRequirementButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const close = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.PATCH('/api/v1/buyer/requirements/{id}', {
          params: { path: { id } },
          body: { status: 'CLOSED' },
        }),
      ),
    onSuccess: () => {
      setConfirming(false);
      toast.show({ title: 'Requirement closed', variant: 'success' });
      router.refresh();
    },
  });
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
        Close
      </Button>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Close this requirement?"
        description={`“${title}” will no longer be shown to suppliers. Quotes you already received stay in your dashboard.`}
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Keep open</Button>
            <Button
              variant="danger"
              loading={close.isPending}
              loadingLabel="Closing"
              onClick={() => close.mutate()}
            >
              Close requirement
            </Button>
          </>
        }
      >
        {close.isError ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errorMessage(close.error)}
          </p>
        ) : null}
      </Modal>
    </>
  );
}

/** Accept or decline a quotation, after a confirmation step. One decision per quote. */
export function QuoteDecision({
  id,
  supplier,
  total,
  compact = false,
}: {
  id: string;
  supplier: string;
  total: number;
  compact?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<'ACCEPTED' | 'REJECTED' | null>(null);
  const decide = useMutation({
    mutationFn: (status: 'ACCEPTED' | 'REJECTED') =>
      unwrap(
        clientApi.PATCH('/api/v1/quotations/{id}', {
          params: { path: { id } },
          body: { status },
        }),
      ),
    onSuccess: (quote) => {
      setPending(null);
      toast.show({
        title: quote.status === 'ACCEPTED' ? 'Quotation accepted' : 'Quotation declined',
        description: `${supplier} has been notified.`,
        variant: 'success',
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.threads });
      router.refresh();
    },
  });
  const accepting = pending === 'ACCEPTED';
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          fullWidth={compact}
          leftIcon={<Check aria-hidden="true" className="size-4" />}
          onClick={() => setPending('ACCEPTED')}
        >
          Accept
        </Button>
        <Button
          size="sm"
          fullWidth={compact}
          leftIcon={<X aria-hidden="true" className="size-4" />}
          onClick={() => setPending('REJECTED')}
        >
          Decline
        </Button>
      </div>
      <Modal
        open={pending !== null}
        onClose={() => setPending(null)}
        title={accepting ? 'Accept this quotation?' : 'Decline this quotation?'}
        description={
          accepting
            ? `You are accepting ${supplier}’s quote of ${formatINR(total, { paise: true })} (GST included). They will be notified to proceed with the order.`
            : `${supplier} will be told you have declined their quote. This cannot be undone.`
        }
        size="sm"
        footer={
          <>
            <Button onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant={accepting ? 'primary' : 'danger'}
              loading={decide.isPending}
              loadingLabel="Saving decision"
              onClick={() => pending && decide.mutate(pending)}
            >
              {accepting ? 'Accept quotation' : 'Decline quotation'}
            </Button>
          </>
        }
      >
        {decide.isError ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errorMessage(decide.error)}
          </p>
        ) : null}
      </Modal>
    </>
  );
}

/** Remove a saved product or supplier from the Saved tab. */
export function RemoveSavedButton({
  type,
  id,
  name,
}: {
  type: 'products' | 'companies';
  id: string;
  name: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.DELETE('/api/v1/users/me/saved/{type}/{id}', {
          params: { path: { type, id } },
        }),
      ),
    onSuccess: () => {
      toast.show({ title: `Removed ${name}`, variant: 'success' });
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedIds });
      router.refresh();
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });
  return (
    <Button
      size="sm"
      variant="ghost"
      fullWidth
      loading={remove.isPending}
      loadingLabel={`Removing ${name}`}
      leftIcon={<Trash2 aria-hidden="true" className="size-4" />}
      onClick={() => remove.mutate()}
    >
      Remove
    </Button>
  );
}
