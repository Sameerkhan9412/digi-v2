'use client';

import { ENQUIRY_STATUSES } from '@digimart/shared';
import { cn, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';

type Status = (typeof ENQUIRY_STATUSES)[number];
const LABELS: Record<Status, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUOTED: 'Quoted',
  WON: 'Won',
  LOST: 'Lost',
};

/**
 * The pipeline as a segmented control (radio group semantics). Replying and quoting move the
 * lead forward automatically; this is for manual changes such as marking it Won or Lost.
 */
export function PipelineSelect({ id, status }: { id: string; status: Status }) {
  const router = useRouter();
  const toast = useToast();
  const [current, setCurrent] = useState(status);
  const update = useMutation({
    mutationFn: (next: Status) =>
      unwrap(
        clientApi.PATCH('/api/v1/seller/enquiries/{id}', {
          params: { path: { id } },
          body: { status: next },
        }),
      ),
    onMutate: (next) => {
      const previous = current;
      setCurrent(next);
      return { previous };
    },
    onSuccess: (_data, next) => {
      toast.show({ title: `Marked as ${LABELS[next]}`, variant: 'success' });
      router.refresh();
    },
    onError: (error, _next, context) => {
      if (context) setCurrent(context.previous);
      toast.show({ title: errorMessage(error), variant: 'error' });
    },
  });

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-navy">Pipeline stage</legend>
      <div className="flex flex-wrap gap-1 rounded-control p-1 shadow-neu-inset">
        {ENQUIRY_STATUSES.map((value) => {
          const active = value === current;
          return (
            <label
              key={value}
              className={cn(
                'relative flex cursor-pointer items-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium',
                'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand',
                active
                  ? value === 'WON'
                    ? 'bg-brand-strong text-white shadow-neu-raised-sm'
                    : value === 'LOST'
                      ? 'bg-danger-strong text-white shadow-neu-raised-sm'
                      : 'bg-surface text-navy shadow-neu-raised-sm'
                  : 'text-teal hover:text-navy',
              )}
            >
              <input
                type="radio"
                name={`pipeline-${id}`}
                value={value}
                checked={active}
                disabled={update.isPending}
                onChange={() => update.mutate(value)}
                className="sr-only"
              />
              {active ? <Check aria-hidden="true" className="size-3.5" /> : null}
              {LABELS[value]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
