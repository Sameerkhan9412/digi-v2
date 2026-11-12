'use client';

import { type AdminAction, ActionButtons } from '@/components/admin/action-buttons';
import { clientApi, unwrap } from '@/lib/client-api';

const HIDE: AdminAction<'hide'> = {
  key: 'hide',
  label: 'Hide',
  variant: 'danger',
  done: 'Review hidden; ratings updated',
  reason: {
    title: 'Hide this review?',
    description: 'It disappears from the product and seller pages and stops counting in ratings.',
    label: 'Internal note (optional)',
    required: false,
    confirmLabel: 'Hide review',
  },
};
const SHOW: AdminAction<'show'> = { key: 'show', label: 'Restore', done: 'Review restored' };

export function ReviewToggle({ id, hidden }: { id: string; hidden: boolean }) {
  return (
    <ActionButtons<'hide' | 'show'>
      size="sm"
      actions={[hidden ? SHOW : HIDE]}
      run={(action, reason) =>
        unwrap(
          clientApi.PATCH('/api/v1/admin/reviews/{id}', {
            params: { path: { id } },
            body: { isHidden: action === 'hide', reason },
          }),
        )
      }
    />
  );
}
