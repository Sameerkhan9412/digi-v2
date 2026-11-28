import { clampSpread, type RenderedPage } from '@digimart/shared';

/** Pure book layout rules, shared by the viewer and its tests. */
export type BookMode = 'double' | 'single';

export interface Leaf {
  /** Shown on the right (before the turn). */
  front: RenderedPage;
  /** Shown on the left after the turn; single-page mode has none. */
  back: RenderedPage | null;
}

/** Leaves of the book: two pages per leaf on a spread, one page per leaf on a phone. */
export function leavesOf(pages: RenderedPage[], mode: BookMode): Leaf[] {
  if (mode === 'single') {
    return pages
      .filter((page, index) => !(page.type === 'blank' && index === pages.length - 1))
      .map((front) => ({ front, back: null }));
  }
  const leaves: Leaf[] = [];
  for (let i = 0; i < pages.length; i += 2) {
    leaves.push({ front: pages[i]!, back: pages[i + 1] ?? null });
  }
  return leaves;
}

/** `flipped` = number of leaves turned over; 0 shows the cover, `leaves` shows the back cover. */
export function nextFlipped(flipped: number, leaves: number, delta: 1 | -1): number {
  return clampSpread(flipped + delta, leaves + 1);
}

/** Horizontal shift that centres the cover (and back cover), which show a single page. */
export function bookShift(flipped: number, leaves: number, mode: BookMode): number {
  if (mode === 'single') return 0;
  if (flipped === 0) return -25;
  if (flipped >= leaves) return 25;
  return 0;
}

export function leafZ(index: number, flipped: number, leaves: number, turning: boolean): number {
  const base = flipped > index ? index : leaves - index;
  return turning ? base + leaves : base;
}

/** "Pages 2–3 of 10" for the footer. */
export function pageLabel(flipped: number, leaves: number, total: number, mode: BookMode): string {
  if (mode === 'single') return `Page ${Math.min(flipped + 1, total)} of ${total}`;
  if (flipped === 0) return `Cover · ${total} pages`;
  if (flipped >= leaves) return 'Back cover';
  const left = flipped * 2;
  return `Pages ${left}–${left + 1} of ${total}`;
}
