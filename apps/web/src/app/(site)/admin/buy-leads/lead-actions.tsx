'use client';

import { type AdminAction, ActionButtons } from '@/components/admin/action-buttons';
import { clientApi, unwrap } from '@/lib/client-api';

type Status = 'PENDING' | 'OPEN' | 'CLOSED' | 'SPAM';
type Action = 'approve' | 'close' | 'spam' | 'reopen';

const note = (title: string, confirmLabel: string, description: string) => ({
  title,
  description,
  label: 'Internal note (optional, not sent to the buyer)',
  required: false,
  confirmLabel,
});

const APPROVE: AdminAction<Action> = {
  key: 'approve',
  label: 'Approve',
  variant: 'primary',
  done: 'Buy lead is live; the buyer was told',
};
const SPAM: AdminAction<Action> = {
  key: 'spam',
  label: 'Spam',
  variant: 'danger',
  done: 'Marked as spam and hidden',
  reason: note(
    'Mark as spam?',
    'Mark as spam',
    'The lead disappears from buy leads and sellers can no longer quote on it.',
  ),
};
const CLOSE: AdminAction<Action> = {
  key: 'close',
  label: 'Close',
  done: 'Buy lead closed',
  reason: note('Close this buy lead?', 'Close lead', 'Sellers can no longer quote on it.'),
};
const REOPEN: AdminAction<Action> = { key: 'reopen', label: 'Reopen', done: 'Buy lead reopened' };

/** Actions per status (mirrors the API state machine). */
const ACTIONS: Record<Status, AdminAction<Action>[]> = {
  PENDING: [APPROVE, SPAM],
  OPEN: [CLOSE, SPAM],
  CLOSED: [REOPEN, SPAM],
  SPAM: [REOPEN],
};

export function LeadActions({ id, status }: { id: string; status: Status }) {
  return (
    <ActionButtons
      size="sm"
      actions={ACTIONS[status]}
      run={(action, reason) =>
        unwrap(
          clientApi.POST('/api/v1/admin/requirements/{id}/moderate', {
            params: { path: { id } },
            body: { action, reason },
          }),
        )
      }
    />
  );
}
