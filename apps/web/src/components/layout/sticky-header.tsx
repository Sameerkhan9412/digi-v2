'use client';

import { cn } from '@digimart/ui';
import { type ReactNode, useEffect, useState } from 'react';

/** Sticky navbar whose shadow deepens once the page scrolls. */
export function StickyHeader({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <div
      className={cn(
        'sticky top-0 z-40 bg-surface transition-shadow duration-200 ease-neu',
        scrolled ? 'shadow-neu-raised' : 'shadow-neu-raised-sm',
      )}
    >
      {children}
    </div>
  );
}
