'use client';

import { ChevronLeft, ChevronRight, Star } from 'lucide-react';
import { Children, type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { cn } from '../cn';
import { IconButton } from './icon-button';

export interface CarouselProps {
  /** Accessible name, e.g. "Featured products". */
  label: string;
  children: ReactNode;
  /** Tailwind width classes for each slide. */
  itemClassName?: string;
  className?: string;
}

/**
 * Horizontal scroll-snap carousel: native swipe on touch, arrow buttons on desktop, and the
 * list stays a plain scrollable region for keyboard and screen-reader users.
 */
export function Carousel({
  label,
  children,
  itemClassName = 'w-[70%] sm:w-[45%] md:w-[31%] lg:w-[23%]',
  className,
}: CarouselProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const update = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setCanPrev(track.scrollLeft > 4);
    setCanNext(track.scrollLeft + track.clientWidth < track.scrollWidth - 4);
  }, []);

  useEffect(() => {
    update();
    const track = trackRef.current;
    if (!track) return;
    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      track.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [update]);

  const scroll = (direction: 1 | -1) => {
    const track = trackRef.current;
    if (track) track.scrollBy({ left: direction * track.clientWidth * 0.9, behavior: 'smooth' });
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      className={cn('relative', className)}
    >
      <ul
        ref={trackRef}
        tabIndex={0}
        className="-mx-2 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-2 pb-4 pt-1 [scrollbar-width:none]"
      >
        {Children.map(children, (child) => (
          <li className={cn('shrink-0 snap-start', itemClassName)}>{child}</li>
        ))}
      </ul>
      <div className="pointer-events-none absolute inset-y-0 -left-3 -right-3 hidden items-center justify-between md:flex">
        <IconButton
          label="Previous"
          icon={<ChevronLeft />}
          onClick={() => scroll(-1)}
          disabled={!canPrev}
          className={cn('pointer-events-auto', !canPrev && 'invisible')}
        />
        <IconButton
          label="Next"
          icon={<ChevronRight />}
          onClick={() => scroll(1)}
          disabled={!canNext}
          className={cn('pointer-events-auto', !canNext && 'invisible')}
        />
      </div>
    </div>
  );
}

/* ───────────── Rating input ───────────── */

export interface RatingInputProps {
  label: string;
  name: string;
  value: number;
  onChange: (value: number) => void;
  error?: string | null;
}

const RATING_WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/** Five native radio buttons styled as stars: arrow keys change the value. */
export function RatingInput({ label, name, value, onChange, error }: RatingInputProps) {
  const id = useId();
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-1.5 text-sm font-medium text-navy">{label}</legend>
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((star) => (
          <label key={star} className="cursor-pointer" onMouseEnter={() => setHover(star)}>
            <input
              type="radio"
              name={name}
              value={star}
              checked={value === star}
              onChange={() => onChange(star)}
              className="peer sr-only"
            />
            <span className="sr-only">
              {star} {star === 1 ? 'star' : 'stars'}, {RATING_WORDS[star - 1]}
            </span>
            <Star
              aria-hidden="true"
              className={cn(
                'size-8 rounded-sm transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand',
                star <= shown
                  ? 'fill-accent-strong text-accent-strong'
                  : 'fill-shadow-dark text-shadow-dark',
              )}
            />
          </label>
        ))}
        <span aria-hidden="true" className="ml-2 text-sm text-teal">
          {shown ? RATING_WORDS[shown - 1] : ''}
        </span>
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-danger-strong">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
