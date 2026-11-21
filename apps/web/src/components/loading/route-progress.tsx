'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/**
 * Feedback while a page or a filter changes: a thin shimmering bar at the top of the window, and
 * the main content dims slightly (via `data-navigating` on <html>, styled in globals.css).
 *
 * It starts on a click on an internal link (or the browser back/forward buttons) and ends when
 * the URL has changed. A safety timeout stops it if navigation never completes (for example a
 * download link or a failed request), so it can never get stuck.
 */
const SAFETY_MS = 8000;

function isInternalNavigation(event: MouseEvent): boolean {
  // Runs in the capture phase, before next/link calls preventDefault.
  if (event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const anchor = (event.target as Element | null)?.closest?.('a');
  if (!anchor?.href || anchor.target === '_blank' || anchor.hasAttribute('download')) return false;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return false;
  // Same page, only a hash change: nothing to load.
  if (url.pathname === window.location.pathname && url.search === window.location.search) {
    return false;
  }
  return true;
}

export function RouteProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [active, setActive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // The URL changed: the navigation has finished.
  useEffect(() => {
    setActive(false);
  }, [pathname, search]);

  useEffect(() => {
    const start = () => {
      setActive(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setActive(false), SAFETY_MS);
    };
    const onClick = (event: MouseEvent) => {
      if (isInternalNavigation(event)) start();
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', start);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', start);
      clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (active) root.setAttribute('data-navigating', '');
    else root.removeAttribute('data-navigating');
    return () => root.removeAttribute('data-navigating');
  }, [active]);

  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      aria-hidden={!active}
      className={`pointer-events-none fixed inset-x-0 top-0 z-[70] h-1 overflow-hidden transition-opacity duration-200 ${
        active ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div className="route-progress-bar h-full w-full bg-brand" />
    </div>
  );
}
