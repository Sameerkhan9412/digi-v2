import { cn } from '@digimart/ui';
import type { ReactNode } from 'react';
import type { Thread } from '@/lib/account';
import { ThreadList } from './thread-list';

/**
 * Two panes from 1024px (list + conversation); below that, the list on /messages and the
 * conversation alone on /messages/[id].
 */
export function MessagesShell({
  threads,
  selectedId,
  children,
}: {
  threads: Thread[];
  selectedId?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-7xl px-0 py-0 sm:px-4 sm:py-6 lg:px-6">
      <div className="grid h-[calc(100dvh-11rem)] min-h-[28rem] overflow-hidden bg-surface sm:rounded-card sm:shadow-neu-raised lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div
          className={cn(
            'min-h-0 overflow-y-auto border-shadow-dark lg:border-r',
            selectedId ? 'hidden lg:block' : 'block',
          )}
        >
          <h2 className="sticky top-0 z-10 border-b border-shadow-dark bg-surface px-4 py-3 font-semibold">
            Messages
          </h2>
          <ThreadList initial={threads} selectedId={selectedId} />
        </div>
        <div className={cn('min-h-0', selectedId ? 'block' : 'hidden lg:block')}>{children}</div>
      </div>
    </div>
  );
}
