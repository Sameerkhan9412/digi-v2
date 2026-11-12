'use client';

import { sendMessageSchema } from '@digimart/shared';
import { Avatar, Button, buttonClasses, cn } from '@digimart/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileSpreadsheet, FileText, Send } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { StatusBadge } from '@/components/dashboard/status-badge';
import type { Message, Thread } from '@/lib/account';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { queryKeys } from '@/lib/queries';

const time = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

function Bubble({
  message,
  role,
  threadId,
}: {
  message: Message;
  role: Thread['role'];
  threadId: string;
}) {
  if (message.kind === 'SYSTEM') {
    return (
      <li className="mx-auto max-w-md rounded-full px-4 py-1.5 text-center text-xs text-teal shadow-neu-inset">
        {message.body}
      </li>
    );
  }
  const quoteHref =
    message.kind === 'QUOTATION' && message.quotationId
      ? role === 'buyer'
        ? `/buyer/quotes/${message.quotationId}`
        : `/seller/quotations?enquiryId=${threadId}`
      : null;
  return (
    <li
      className={cn(
        'flex max-w-[85%] flex-col gap-1',
        message.mine ? 'self-end items-end' : 'self-start',
      )}
    >
      <div
        className={cn(
          'rounded-card px-4 py-3 text-[15px] leading-relaxed',
          message.mine ? 'bg-brand-strong text-white' : 'bg-surface shadow-neu-raised-sm',
        )}
      >
        {message.kind === 'QUOTATION' ? (
          <p
            className={cn(
              'mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide',
              message.mine ? 'text-white/90' : 'text-brand-strong',
            )}
          >
            <FileSpreadsheet aria-hidden="true" className="size-3.5" />
            Quotation
          </p>
        ) : null}
        <p className="whitespace-pre-line break-words">{message.body}</p>
        {quoteHref ? (
          <Link
            href={quoteHref}
            className={buttonClasses({ size: 'sm', variant: 'primary', className: 'mt-3' })}
          >
            {role === 'buyer' ? 'View and compare quote' : 'View sent quotations'}
          </Link>
        ) : null}
        {message.attachments.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-1">
            {message.attachments.map((file) => (
              <li key={file.publicId}>
                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'inline-flex items-center gap-1.5 text-sm underline',
                    message.mine ? 'text-white' : 'text-brand-strong',
                  )}
                >
                  <FileText aria-hidden="true" className="size-4" />
                  {file.name}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <span className="px-1 text-xs text-muted">
        {message.mine ? 'You' : message.senderName} ·{' '}
        <time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time>
        {message.mine && message.readAt ? ' · Read' : ''}
      </span>
    </li>
  );
}

/**
 * One conversation. Polls every 15 seconds (real-time sockets arrive in Phase 5); opening it
 * marks the other side's messages as read, so the unread badges are refreshed too.
 */
export function Conversation({ thread, initial }: { thread: Thread; initial: Message[] }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const messages = useQuery({
    queryKey: queryKeys.messages(thread.id),
    queryFn: () =>
      unwrap(
        clientApi.GET('/api/v1/threads/{id}/messages', {
          params: { path: { id: thread.id }, query: { limit: 50 } },
        }),
      ),
    initialData: initial,
    refetchInterval: 15_000,
  });
  useEffect(() => {
    client.setQueryData(queryKeys.messages(thread.id), initial);
  }, [client, thread.id, initial]);
  // The API returns newest first; read top to bottom.
  const ordered = [...messages.data].reverse();
  const lastId = ordered[ordered.length - 1]?.id;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [lastId]);

  useEffect(() => {
    // Viewing marks messages read: refresh the navbar badge and the list counts.
    void client.invalidateQueries({ queryKey: queryKeys.unreadMessages });
    void client.invalidateQueries({ queryKey: queryKeys.threads, exact: true });
  }, [client, lastId]);

  const send = useMutation({
    mutationFn: (body: string) =>
      unwrap(
        clientApi.POST('/api/v1/threads/{id}/messages', {
          params: { path: { id: thread.id } },
          body: { body, attachments: [] },
        }),
      ),
    onSuccess: (message) => {
      setDraft('');
      client.setQueryData<Message[]>(queryKeys.messages(thread.id), (current = []) => [
        message,
        ...current.filter((m) => m.id !== message.id),
      ]);
      void client.invalidateQueries({ queryKey: queryKeys.threads, exact: true });
    },
    onError: (cause) => setError(errorMessage(cause)),
  });

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const parsed = sendMessageSchema.safeParse({ body: draft });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Write a message first.');
      return;
    }
    setError(null);
    send.mutate(parsed.data.body);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit();
  }

  return (
    <section aria-labelledby="conversation-title" className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-shadow-dark px-4 py-3">
        <Link
          href="/messages"
          aria-label="All conversations"
          className="inline-flex size-9 items-center justify-center rounded-full text-teal hover:shadow-neu-raised-sm lg:hidden"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        <Avatar name={thread.counterpart.name} src={thread.counterpart.image?.thumb} />
        <div className="min-w-0 flex-1">
          <h1 id="conversation-title" className="truncate font-semibold">
            {thread.counterpart.name}
          </h1>
          <p className="truncate text-sm text-teal">{thread.subject}</p>
        </div>
        {thread.role === 'buyer' ? (
          <StatusBadge kind="enquiry" status={thread.status} />
        ) : (
          <StatusBadge kind="pipeline" status={thread.status} />
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        <ol aria-label="Messages" aria-live="polite" className="flex flex-col gap-4">
          {ordered.map((message) => (
            <Bubble key={message.id} message={message} role={thread.role} threadId={thread.id} />
          ))}
        </ol>
        <div ref={bottom} />
      </div>

      <form onSubmit={submit} className="flex flex-col gap-2 border-t border-shadow-dark p-3">
        <label htmlFor="reply" className="sr-only">
          Write a reply
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="reply"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            maxLength={4000}
            placeholder="Write a reply…"
            aria-describedby={error ? 'reply-error' : 'reply-hint'}
            aria-invalid={error ? true : undefined}
            className="min-h-12 flex-1 resize-y rounded-control border border-edge bg-surface px-4 py-3 text-navy shadow-neu-inset placeholder:text-muted"
          />
          <Button
            type="submit"
            variant="primary"
            loading={send.isPending}
            loadingLabel="Sending"
            leftIcon={<Send aria-hidden="true" className="size-4" />}
          >
            Send
          </Button>
        </div>
        {error ? (
          <p id="reply-error" role="alert" className="text-sm text-danger-strong">
            {error}
          </p>
        ) : (
          <p id="reply-hint" className="hidden text-xs text-muted sm:block">
            Ctrl + Enter to send. Replies are also emailed to the other side.
          </p>
        )}
      </form>
    </section>
  );
}
