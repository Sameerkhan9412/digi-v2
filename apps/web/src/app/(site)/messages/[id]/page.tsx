import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Conversation } from '@/components/messages/conversation';
import { MessagesShell } from '@/components/messages/messages-shell';
import { getThread, getThreadMessages, getThreads } from '@/lib/account';

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: 'Conversation' };

/** One conversation; the list stays beside it on large screens. */
export default async function ConversationPage({ params }: Props) {
  const { id } = await params;
  const thread = await getThread(id);
  if (!thread) notFound();
  // Messages after the header: fetching them marks them read, so the list shows fresh counts.
  const messages = await getThreadMessages(id);
  const threads = await getThreads();
  return (
    <MessagesShell threads={threads.data} selectedId={id}>
      <Conversation thread={thread} initial={messages.data} />
    </MessagesShell>
  );
}
