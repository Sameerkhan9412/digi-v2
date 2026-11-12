'use client';

import { useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type AdminAction, ActionButtons } from '@/components/admin/action-buttons';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';

type Status = 'DRAFT' | 'PENDING' | 'ACTIVE' | 'REJECTED';
type Action = 'approve' | 'reject';

const APPROVE: AdminAction<Action> = {
  key: 'approve',
  label: 'Approve',
  variant: 'primary',
  done: 'Product approved; it is live',
};
const REJECT: AdminAction<Action> = {
  key: 'reject',
  label: 'Reject',
  variant: 'danger',
  done: 'Product rejected; the seller was told why',
  reason: {
    title: 'Reject this product?',
    description:
      'It leaves the marketplace (and Featured). The seller sees the reason and can resubmit.',
    label: 'What should the seller fix?',
    required: true,
    confirmLabel: 'Reject product',
  },
};

/** Moderation actions per status (mirrors the API; drafts are the seller's own business). */
const ACTIONS: Record<Status, AdminAction<Action>[]> = {
  PENDING: [APPROVE, REJECT],
  ACTIVE: [{ ...REJECT, label: 'Take down' }],
  REJECTED: [{ ...APPROVE, label: 'Approve anyway' }],
  DRAFT: [],
};

export function ProductModeration({
  id,
  status,
  size,
}: {
  id: string;
  status: Status;
  size?: 'sm' | 'md';
}) {
  const actions = ACTIONS[status];
  if (actions.length === 0) {
    return (
      <p className="text-sm text-muted">Drafts are not moderated until the seller publishes.</p>
    );
  }
  return (
    <ActionButtons
      size={size}
      actions={actions}
      run={(action, reason) =>
        unwrap(
          clientApi.POST('/api/v1/admin/products/{id}/moderate', {
            params: { path: { id } },
            body: { action, reason },
          }),
        )
      }
    />
  );
}

/** Feature on (or remove from) the homepage "Featured products" carousel. */
export function FeatureToggle({ id, featured }: { id: string; featured: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: () =>
      unwrap(
        clientApi.PATCH('/api/v1/admin/products/{id}', {
          params: { path: { id } },
          body: { isFeatured: !featured },
        }),
      ),
    onSuccess: () => {
      toast.show({
        title: featured ? 'Removed from Featured' : 'Added to Featured products',
        variant: 'success',
      });
      router.refresh();
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });
  return (
    <button
      type="button"
      onClick={() => mutation.mutate()}
      disabled={mutation.isPending}
      aria-pressed={featured}
      className="text-sm font-semibold text-brand-strong hover:underline disabled:opacity-60"
    >
      {featured ? 'Unfeature' : 'Feature on homepage'}
    </button>
  );
}

/** Compact actions in the table row. */
export function ProductRowActions({
  id,
  status,
  featured,
}: {
  id: string;
  status: Status;
  featured: boolean;
}) {
  if (status === 'ACTIVE') return <FeatureToggle id={id} featured={featured} />;
  if (status === 'DRAFT') return null;
  return <ProductModeration id={id} status={status} size="sm" />;
}
