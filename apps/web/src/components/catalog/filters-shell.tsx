'use client';

import { Button, Drawer } from '@digimart/ui';
import { SlidersHorizontal } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';

/** Sidebar on desktop, a drawer behind a "Filters" button below lg. */
export function FiltersShell({
  children,
  activeCount = 0,
}: {
  children: ReactNode;
  activeCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  useEffect(() => setOpen(false), [pathname, searchParams]);

  return (
    <>
      <aside aria-label="Filters" className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-40 rounded-card bg-surface p-5 shadow-neu-raised-sm">
          {children}
        </div>
      </aside>
      <div className="lg:hidden">
        <Button
          size="sm"
          onClick={() => setOpen(true)}
          leftIcon={<SlidersHorizontal aria-hidden="true" className="size-4" />}
          aria-haspopup="dialog"
        >
          Filters{activeCount > 0 ? ` (${activeCount})` : ''}
        </Button>
        <Drawer open={open} onClose={() => setOpen(false)} title="Filters" side="right">
          {children}
        </Drawer>
      </div>
    </>
  );
}
