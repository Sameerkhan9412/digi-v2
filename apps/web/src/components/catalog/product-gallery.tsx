'use client';

import { cn, IconButton } from '@digimart/ui';
import { ChevronLeft, ChevronRight, Expand, Package, X } from 'lucide-react';
import Image from 'next/image';
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ProductDetail } from '@/lib/catalog';

type GalleryImage = ProductDetail['images'][number];

/**
 * Product gallery: thumbnails, zoom on hover (desktop), a full-screen lightbox (native
 * dialog: Esc, focus trap, arrow keys) and swipe on touch screens.
 */
export function Gallery({ images, name }: { images: GalleryImage[]; name: string }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [lightbox, setLightbox] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const startX = useRef<number | null>(null);
  const count = images.length;
  const current = images[index];

  const go = (next: number) => setIndex(((next % count) + count) % count);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (lightbox && !dialog.open) dialog.showModal();
    if (!lightbox && dialog.open) dialog.close();
  }, [lightbox]);

  if (!current) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-card bg-white text-muted shadow-neu-inset">
        <Package aria-hidden="true" className="size-16" />
        <span className="sr-only">No image available</span>
      </div>
    );
  }

  const onMove = (event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setZoom({
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    });
  };
  const swipeStart = (event: PointerEvent) => {
    startX.current = event.clientX;
  };
  const swipeEnd = (event: PointerEvent) => {
    if (startX.current === null) return;
    const dx = event.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 40 && count > 1) go(index + (dx < 0 ? 1 : -1));
  };
  const onDialogKey = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === 'ArrowRight') go(index + 1);
    if (event.key === 'ArrowLeft') go(index - 1);
  };

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-label={`Open image ${index + 1} of ${count} full screen`}
        onClick={() => setLightbox(true)}
        onMouseMove={onMove}
        onMouseLeave={() => setZoom(null)}
        onPointerDown={swipeStart}
        onPointerUp={swipeEnd}
        className="group relative block aspect-square w-full cursor-zoom-in touch-pan-y overflow-hidden rounded-card bg-white shadow-neu-raised-sm"
      >
        <Image
          src={current.full}
          alt={current.alt ?? name}
          fill
          unoptimized
          priority
          sizes="(min-width: 1024px) 40vw, 100vw"
          className="object-contain transition-transform duration-200"
          style={
            zoom ? { transform: 'scale(1.9)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined
          }
        />
        <span
          aria-hidden="true"
          className="absolute bottom-3 right-3 rounded-full bg-surface/90 p-2 text-teal shadow-neu-raised-sm"
        >
          <Expand className="size-4" />
        </span>
        {count > 1 ? (
          <span
            aria-hidden="true"
            className="absolute bottom-3 left-3 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-medium text-navy shadow-neu-raised-sm"
          >
            {index + 1} / {count}
          </span>
        ) : null}
      </button>

      {count > 1 ? (
        <ul aria-label="Product images" className="flex gap-2 overflow-x-auto pb-1">
          {images.map((image, i) => (
            <li key={image.url} className="shrink-0">
              <button
                type="button"
                aria-label={`Show image ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
                onClick={() => setIndex(i)}
                className={cn(
                  'relative block size-16 overflow-hidden rounded-control bg-white transition-shadow',
                  i === index
                    ? 'shadow-neu-inset ring-2 ring-brand'
                    : 'shadow-neu-raised-sm hover:shadow-neu-raised',
                )}
              >
                <Image
                  src={image.thumb}
                  alt=""
                  fill
                  unoptimized
                  sizes="64px"
                  className="object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <dialog
        ref={dialogRef}
        aria-label={`${name} images`}
        onClose={() => setLightbox(false)}
        onKeyDown={onDialogKey}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-navy/95 p-0 backdrop:bg-navy/80"
      >
        {lightbox ? (
          <div
            className="relative flex h-full flex-col"
            onPointerDown={swipeStart}
            onPointerUp={swipeEnd}
          >
            <div className="flex items-center justify-between p-3 text-white">
              <p aria-live="polite" className="text-sm">
                {index + 1} / {count}
              </p>
              <IconButton label="Close" icon={<X />} onClick={() => setLightbox(false)} />
            </div>
            <div className="relative flex-1">
              <Image
                src={current.full}
                alt={current.alt ?? name}
                fill
                unoptimized
                sizes="100vw"
                className="object-contain"
              />
            </div>
            {count > 1 ? (
              <div className="flex justify-center gap-4 p-4">
                <IconButton
                  label="Previous image"
                  icon={<ChevronLeft />}
                  onClick={() => go(index - 1)}
                />
                <IconButton
                  label="Next image"
                  icon={<ChevronRight />}
                  onClick={() => go(index + 1)}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
