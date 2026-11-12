'use client';

import { buttonClasses, cn, IconButton } from '@digimart/ui';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { Home } from '@/lib/catalog';

const INTERVAL_MS = 5000;

/**
 * Hero banner slider. Autoplays every 5 s, pauses on hover/focus, has a visible pause button
 * (WCAG 2.2.2), arrows, dots and swipe. Autoplay is off when the user prefers reduced motion.
 */
export function HeroSlider({ banners }: { banners: Home['banners'] }) {
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const startX = useRef<number | null>(null);
  const count = banners.length;

  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const playing = count > 1 && !userPaused && !hovered && !reducedMotion;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => go(index + 1), INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [playing, index, go]);

  if (count === 0) return null;

  const onPointerDown = (event: PointerEvent) => {
    startX.current = event.clientX;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (startX.current === null) return;
    const dx = event.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Highlights"
      className="relative overflow-hidden rounded-card shadow-neu-raised"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <div
        className="relative aspect-[16/10] w-full touch-pan-y sm:aspect-[21/9]"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        {banners.map((banner, i) => (
          <div
            key={banner.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}: ${banner.title}`}
            aria-hidden={i !== index}
            className={cn(
              'absolute inset-0 transition-opacity duration-500 ease-neu',
              i === index ? 'opacity-100' : 'pointer-events-none opacity-0',
            )}
          >
            <Image
              src={banner.image.full}
              alt=""
              fill
              unoptimized
              priority={i === 0}
              sizes="(min-width: 1280px) 1200px, 100vw"
              className="object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 p-4 sm:p-8">
              <div className="max-w-xl rounded-card bg-navy/85 p-5 text-white backdrop-blur-[2px] sm:p-6">
                <h2 className="font-heading text-xl font-semibold leading-tight sm:text-3xl">
                  {banner.title}
                </h2>
                {banner.subtitle ? (
                  <p className="mt-2 text-sm text-white/90 sm:text-base">{banner.subtitle}</p>
                ) : null}
                {banner.ctaLabel && banner.ctaHref ? (
                  <Link
                    href={banner.ctaHref}
                    tabIndex={i === index ? 0 : -1}
                    className={buttonClasses({ variant: 'accent', className: 'mt-4' })}
                  >
                    {banner.ctaLabel}
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>

      {count > 1 ? (
        <>
          <div className="absolute inset-y-0 left-2 hidden items-center sm:flex">
            <IconButton
              label="Previous slide"
              icon={<ChevronLeft />}
              onClick={() => go(index - 1)}
            />
          </div>
          <div className="absolute inset-y-0 right-2 hidden items-center sm:flex">
            <IconButton label="Next slide" icon={<ChevronRight />} onClick={() => go(index + 1)} />
          </div>
          <div className="absolute right-3 top-3 flex items-center gap-2 rounded-full bg-surface/90 px-2 py-1 shadow-neu-raised-sm">
            <IconButton
              label={userPaused ? 'Play slideshow' : 'Pause slideshow'}
              icon={userPaused ? <Play /> : <Pause />}
              variant="ghost"
              size="sm"
              onClick={() => setUserPaused((value) => !value)}
            />
            <ul className="flex items-center gap-1.5 pr-1">
              {banners.map((banner, i) => (
                <li key={banner.id}>
                  <button
                    type="button"
                    aria-label={`Go to slide ${i + 1}`}
                    aria-current={i === index ? 'true' : undefined}
                    onClick={() => go(i)}
                    className={cn(
                      'block h-2.5 rounded-full transition-all duration-200',
                      i === index ? 'w-6 bg-brand-strong' : 'w-2.5 bg-edge',
                    )}
                  />
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </section>
  );
}
