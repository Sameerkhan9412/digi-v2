import { MessageSquare } from 'lucide-react';
import { MessagesShell } from '@/components/messages/messages-shell';
import { getThreads } from '@/lib/account';

/** `/messages`: conversation list (and an empty right pane on large screens). */
export default async function MessagesPage() {
  const threads = await getThreads();
  return (
    <MessagesShell threads={threads.data}>
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-muted">
        <MessageSquare aria-hidden="true" className="size-10 text-teal" />
        <h1 className="text-lg font-semibold text-navy">Your conversations</h1>
        <p className="max-w-sm">
          Pick a conversation to read replies, see quotations and answer suppliers.
        </p>
      </div>
    </MessagesShell>
  );
}
