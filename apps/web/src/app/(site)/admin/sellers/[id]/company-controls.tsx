'use client';

import { Switch, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { type AdminAction, ActionButtons } from '@/components/admin/action-buttons';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';

type Status = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
type Action = 'approve' | 'reject' | 'suspend';

const APPROVE: AdminAction<Action> = {
  key: 'approve',
  label: 'Approve',
  variant: 'primary',
  done: 'Seller approved and notified',
};
const REJECT: AdminAction<Action> = {
  key: 'reject',
  label: 'Reject',
  variant: 'danger',
  done: 'Application rejected; the seller was told why',
  reason: {
    title: 'Reject this application?',
    description:
      'The seller sees this reason and can fix the profile; editing sends it back to the queue.',
    label: 'Reason for the seller',
    required: true,
    confirmLabel: 'Reject application',
  },
};
const SUSPEND: AdminAction<Action> = {
  key: 'suspend',
  label: 'Suspend',
  variant: 'danger',
  done: 'Seller suspended; listings are hidden',
  reason: {
    title: 'Suspend this seller?',
    description:
      'The company page and every listing disappear from the marketplace until you reinstate it. The seller is told why.',
    label: 'Reason for the seller',
    required: true,
    confirmLabel: 'Suspend seller',
  },
};

/** Which moderation actions apply in each status (mirrors the API's state machine). */
const ACTIONS: Record<Status, AdminAction<Action>[]> = {
  PENDING: [APPROVE, REJECT],
  APPROVED: [SUSPEND],
  REJECTED: [{ ...APPROVE, label: 'Approve anyway' }],
  SUSPENDED: [{ ...APPROVE, label: 'Reinstate', done: 'Seller reinstated and notified' }],
};

export function CompanyModeration({ id, status }: { id: string; status: Status }) {
  return (
    <ActionButtons
      actions={ACTIONS[status]}
      run={(action, reason) =>
        unwrap(
          clientApi.POST('/api/v1/admin/companies/{id}/moderate', {
            params: { path: { id } },
            body: { action, reason },
          }),
        )
      }
    />
  );
}

type Badges = { isVerified: boolean; gstVerified: boolean; isPremium: boolean };

/** Verified / GST-verified / Premium switches, saved one at a time. */
export function CompanyBadges({
  id,
  initial,
  hasGstin,
}: {
  id: string;
  initial: Badges;
  hasGstin: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [badges, setBadges] = useState(initial);

  const save = useMutation({
    mutationFn: (change: Partial<Badges>) =>
      unwrap(
        clientApi.PATCH('/api/v1/admin/companies/{id}', {
          params: { path: { id } },
          body: change,
        }),
      ),
    onMutate: (change) => {
      const previous = badges;
      setBadges((current) => ({ ...current, ...change }));
      return { previous };
    },
    onError: (error, _change, context) => {
      if (context) setBadges(context.previous);
      toast.show({ title: errorMessage(error), variant: 'error' });
    },
    onSuccess: () => {
      toast.show({ title: 'Badges updated', variant: 'success' });
      router.refresh();
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <Switch
        label="Verified supplier"
        description="Business documents checked by our team."
        checked={badges.isVerified}
        disabled={save.isPending}
        onChange={(isVerified) => save.mutate({ isVerified })}
      />
      <Switch
        label="GST verified"
        description={hasGstin ? 'The GSTIN matches the business.' : 'Needs a GSTIN on the profile.'}
        checked={badges.gstVerified}
        disabled={save.isPending || (!hasGstin && !badges.gstVerified)}
        onChange={(gstVerified) => save.mutate({ gstVerified })}
      />
      <Switch
        label="Premium"
        description="Highlighted listings (paid plans arrive in Phase 3)."
        checked={badges.isPremium}
        disabled={save.isPending}
        onChange={(isPremium) => save.mutate({ isPremium })}
      />
    </div>
  );
}
