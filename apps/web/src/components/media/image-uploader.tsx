'use client';

import { type MediaPurpose } from '@digimart/shared';
import { Badge, cn, IconButton } from '@digimart/ui';
import { ChevronLeft, ChevronRight, ImagePlus, Trash2 } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useId, useState } from 'react';
import { formatsFor, uploadErrorMessage, useCloudinaryUpload, validateFile } from '@/lib/uploads';

export interface ImageValue {
  url: string;
  publicId: string;
  alt?: string | null;
}

/** Cloudinary thumbnail for previews (non-Cloudinary URLs are shown as they are). */
export function thumbOf(url: string): string {
  return url.replace('/image/upload/', '/image/upload/c_fill,w_240,h_240,f_auto,q_auto/');
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/**
 * Multi-image uploader: pick several files, see progress, drag to reorder (or use the arrow
 * buttons, which work by keyboard), remove. The first image is the cover.
 */
export function ImageUploader({
  value,
  onChange,
  max = 10,
  purpose = 'product',
  label = 'Images',
  error: externalError,
}: {
  value: ImageValue[];
  onChange: (images: ImageValue[]) => void;
  max?: number;
  purpose?: MediaPurpose;
  label?: string;
  error?: string | null;
}) {
  const inputId = useId();
  const hintId = useId();
  const upload = useCloudinaryUpload(purpose);
  const [uploading, setUploading] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const busy = Object.keys(uploading).length > 0;
  const remaining = max - value.length;

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    setError(null);
    if (files.length > remaining) setError(`You can add ${remaining} more image(s).`);
    let current = value;
    for (const file of files.slice(0, remaining)) {
      const problem = validateFile(file, purpose);
      if (problem) {
        setError(problem);
        continue;
      }
      const key = `${file.name}-${file.size}-${file.lastModified}`;
      setUploading((u) => ({ ...u, [key]: 0 }));
      try {
        const image = await upload(file, (percent) =>
          setUploading((u) => ({ ...u, [key]: percent })),
        );
        current = [...current, { ...image, alt: null }];
        onChange(current);
      } catch (cause) {
        setError(uploadErrorMessage(cause));
      } finally {
        setUploading(({ [key]: _done, ...rest }) => rest);
      }
    }
  }

  const reorder = (from: number, to: number) => {
    const next = move(value, from, to);
    if (next === value) return;
    onChange(next);
    setAnnouncement(`Image moved to position ${to + 1} of ${value.length}.`);
  };

  const onDrop = (event: DragEvent<HTMLLIElement>, index: number) => {
    event.preventDefault();
    if (dragging !== null) reorder(dragging, index);
    setDragging(null);
  };

  const shownError = externalError ?? error;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-navy">{label}</span>
      <p id={hintId} className="text-xs text-muted">
        Up to {max} images, JPG, PNG or WebP, 5 MB each. Drag to reorder; the first image is the
        cover.
      </p>
      <ul
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
        aria-describedby={hintId}
      >
        {value.map((image, index) => (
          <li
            key={image.publicId}
            draggable
            onDragStart={() => setDragging(index)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => onDrop(event, index)}
            onDragEnd={() => setDragging(null)}
            className={cn(
              'group relative flex flex-col overflow-hidden rounded-control bg-white shadow-neu-raised-sm',
              dragging === index && 'opacity-50',
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- remote preview of a fresh upload */}
            <img
              src={thumbOf(image.url)}
              alt={image.alt ?? `Image ${index + 1}`}
              className="aspect-square w-full cursor-grab object-cover"
            />
            {index === 0 ? (
              <Badge className="absolute left-2 top-2" variant="success">
                Cover
              </Badge>
            ) : null}
            <div className="flex items-center justify-between gap-1 bg-surface px-1 py-1">
              <IconButton
                label={`Move image ${index + 1} left`}
                icon={<ChevronLeft />}
                size="sm"
                variant="ghost"
                disabled={index === 0}
                onClick={() => reorder(index, index - 1)}
              />
              <IconButton
                label={`Remove image ${index + 1}`}
                icon={<Trash2 />}
                size="sm"
                variant="ghost"
                onClick={() => {
                  onChange(value.filter((_, i) => i !== index));
                  setAnnouncement(`Image ${index + 1} removed.`);
                }}
              />
              <IconButton
                label={`Move image ${index + 1} right`}
                icon={<ChevronRight />}
                size="sm"
                variant="ghost"
                disabled={index === value.length - 1}
                onClick={() => reorder(index, index + 1)}
              />
            </div>
          </li>
        ))}
        {Object.entries(uploading).map(([key, percent]) => (
          <li
            key={key}
            className="flex aspect-square flex-col items-center justify-center gap-2 rounded-control p-3 text-xs text-muted shadow-neu-inset"
          >
            Uploading…
            <progress value={percent} max={100} aria-label="Upload progress" className="w-full" />
          </li>
        ))}
        {remaining > 0 ? (
          <li>
            <label
              htmlFor={inputId}
              className={cn(
                'flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-control border border-dashed border-edge text-sm text-teal transition-shadow hover:shadow-neu-raised-sm',
                'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand',
                busy && 'pointer-events-none opacity-60',
              )}
            >
              <ImagePlus aria-hidden="true" className="size-6" />
              Add images
              <input
                id={inputId}
                type="file"
                multiple
                accept={formatsFor(purpose)
                  .map((f) => `.${f}`)
                  .join(',')}
                className="sr-only"
                disabled={busy}
                onChange={(event) => void pick(event)}
              />
            </label>
          </li>
        ) : null}
      </ul>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {shownError ? (
        <p role="alert" className="text-sm text-danger-strong">
          {shownError}
        </p>
      ) : null}
    </div>
  );
}

/** One image (company logo or banner, or admin site content) with replace and remove. */
export function SingleImageField({
  label,
  value,
  onChange,
  aspect = 'square',
  purpose = 'company',
  hint,
  error: externalError,
}: {
  label: string;
  value: ImageValue | null;
  onChange: (image: ImageValue | null) => void;
  aspect?: 'square' | 'banner';
  /** Upload folder: "company" for sellers, "cms" for admin-managed content. */
  purpose?: Extract<MediaPurpose, 'company' | 'cms'>;
  hint?: string;
  error?: string | null;
}) {
  const inputId = useId();
  const upload = useCloudinaryUpload(purpose);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = validateFile(file, purpose);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setProgress(0);
    try {
      onChange({ ...(await upload(file, setProgress)), alt: null });
    } catch (cause) {
      setError(uploadErrorMessage(cause));
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-navy">{label}</span>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      <div
        className={cn(
          'relative flex items-center justify-center overflow-hidden rounded-control bg-white shadow-neu-inset',
          aspect === 'square' ? 'size-32' : 'aspect-[4/1] w-full',
        )}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote preview of a fresh upload
          <img
            src={value.url}
            alt={label}
            className={cn('size-full', aspect === 'square' ? 'object-contain p-2' : 'object-cover')}
          />
        ) : (
          <ImagePlus aria-hidden="true" className="size-8 text-muted" />
        )}
        {progress !== null ? (
          <progress
            value={progress}
            max={100}
            aria-label={`${label} upload progress`}
            className="absolute inset-x-3 bottom-3"
          />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <label
          htmlFor={inputId}
          className="inline-flex h-9 cursor-pointer items-center rounded-control px-3 text-sm font-medium text-navy shadow-neu-raised-sm focus-within:outline-2 focus-within:outline-brand"
        >
          {value ? 'Replace' : 'Upload'}
          <input
            id={inputId}
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            className="sr-only"
            onChange={(event) => void pick(event)}
            disabled={progress !== null}
          />
        </label>
        {value ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="h-9 rounded-control px-3 text-sm font-medium text-danger-strong hover:underline"
          >
            Remove
          </button>
        ) : null}
      </div>
      {error || externalError ? (
        <p role="alert" className="text-sm text-danger-strong">
          {error ?? externalError}
        </p>
      ) : null}
    </div>
  );
}
