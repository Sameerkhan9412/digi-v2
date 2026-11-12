'use client';

import { ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId } from 'react';

/**
 * Sort dropdown. Navigates on change; the surrounding GET form keeps it working without JS
 * (the "Sort" button is shown only when scripting is unavailable).
 */
export function SortSelect({
  options,
  value,
  hrefFor,
}: {
  options: readonly { value: string; label: string }[];
  value: string;
  /** Pre-computed URL for each option (computed on the server). */
  hrefFor: Record<string, string>;
}) {
  const router = useRouter();
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="whitespace-nowrap text-sm text-teal">
        Sort by
      </label>
      <div className="relative">
        <select
          id={id}
          name="sort"
          value={value}
          onChange={(event) => {
            const href = hrefFor[event.target.value];
            if (href) router.push(href, { scroll: false });
          }}
          className="h-10 appearance-none rounded-full border border-edge bg-surface pl-4 pr-9 text-sm text-navy shadow-neu-inset"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-teal"
        />
      </div>
      <noscript>
        <button type="submit" className="text-sm text-brand-strong underline">
          Sort
        </button>
      </noscript>
    </div>
  );
}
