'use client';

import { BILLING_RULES } from '@digimart/shared';
import { Button, Modal } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { Coins, Unlock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

/**
 * Seller-only: unlock the buyer's contact details for one lead credit (ADR-0014). The cost and
 * the balance afterwards are shown in a confirmation first; the API charges each lead once, so
 * opening it again later is free.
 */
export function UnlockButton({ leadId, credits }: { leadId: string; credits: number | null }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const cost = BILLING_RULES.CREDITS_PER_UNLOCK;
  const unlock = useMutation({
    mutationFn: () =>
      unwrap(clientApi.POST('/api/v1/buy-leads/{id}/unlock', { params: { path: { id: leadId } } })),
    onSuccess: () => {
      setConfirming(false);
      router.refresh();
    },
  });
  const noCredits =
    credits === 0 ||
    (unlock.error instanceof ApiError && unlock.error.code === 'INSUFFICIENT_CREDITS');

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="accent"
        fullWidth
        loading={unlock.isSuccess}
        loadingLabel="Opening contact details"
        leftIcon={<Unlock aria-hidden="true" className="size-4" />}
        disabled={credits === 0}
        onClick={() => {
          unlock.reset();
          setConfirming(true);
        }}
      >
        Unlock contact details
      </Button>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Coins aria-hidden="true" className="size-3.5" />
        Costs {cost} lead credit
        {credits !== null ? ` · you have ${n(credits)}` : ''}
      </p>
      {noCredits && !confirming ? (
        <p role="alert" className="text-sm text-danger-strong">
          You have no lead credits left.{' '}
          <Link href="/pricing#credits" className="font-semibold underline">
            Buy credits
          </Link>{' '}
          or upgrade your plan.
        </p>
      ) : null}

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        size="sm"
        title="Unlock this buyer’s contact details?"
        description="You will see the buyer’s name, phone and email, and can contact them directly."
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button
              variant="accent"
              loading={unlock.isPending}
              loadingLabel="Unlocking"
              disabled={noCredits}
              onClick={() => unlock.mutate()}
            >
              Use {cost} credit
            </Button>
          </>
        }
      >
        <dl className="divide-y divide-edge/60 text-sm">
          <div className="flex justify-between py-2">
            <dt className="text-teal">Cost</dt>
            <dd className="font-semibold">
              {cost} lead credit{cost === 1 ? '' : 's'}
            </dd>
          </div>
          {credits !== null ? (
            <div className="flex justify-between py-2">
              <dt className="text-teal">Balance after</dt>
              <dd className="font-semibold">{n(Math.max(0, credits - cost))}</dd>
            </div>
          ) : null}
        </dl>
        <p className="mt-3 text-xs text-muted">
          Charged once: opening this lead again later is free.
        </p>
        {unlock.isError ? (
          <p role="alert" className="mt-3 text-sm text-danger-strong">
            {noCredits ? (
              <>
                You have no lead credits left.{' '}
                <Link href="/pricing#credits" className="font-semibold underline">
                  Buy credits
                </Link>
                .
              </>
            ) : (
              errorMessage(unlock.error)
            )}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
