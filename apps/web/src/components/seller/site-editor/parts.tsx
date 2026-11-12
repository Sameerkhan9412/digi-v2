'use client';

import { Card, IconButton } from '@digimart/ui';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { ThemeDraft } from '@/lib/sites/editor';

/** What every editor section receives: the draft, a setter, and field errors keyed by path. */
export interface PartProps {
  draft: ThemeDraft;
  set: <K extends keyof ThemeDraft>(key: K, value: ThemeDraft[K]) => void;
  errors: Record<string, string>;
}

/** A titled panel of related settings. */
export function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Card as="section" aria-labelledby={id} className="flex flex-col gap-5">
      <div>
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-teal">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

/** Move up, move down and remove for one row of a list. `name` makes the labels specific. */
export function RowControls({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton
        label={`Move ${name} up`}
        icon={<ArrowUp />}
        size="sm"
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      />
      <IconButton
        label={`Move ${name} down`}
        icon={<ArrowDown />}
        size="sm"
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      />
      {onRemove ? (
        <IconButton label={`Remove ${name}`} icon={<Trash2 />} size="sm" onClick={onRemove} />
      ) : null}
    </div>
  );
}

/** Replaces item `index` of an array field, or removes it when `item` is null. */
export function replaceAt<T>(items: readonly T[], index: number, item: T | null): T[] {
  return item === null
    ? items.filter((_, i) => i !== index)
    : items.map((current, i) => (i === index ? item : current));
}
