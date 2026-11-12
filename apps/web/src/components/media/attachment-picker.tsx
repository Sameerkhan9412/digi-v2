'use client';

import { type MediaPurpose } from '@digimart/shared';
import { cn, IconButton } from '@digimart/ui';
import { FileText, Paperclip, X } from 'lucide-react';
import { type ChangeEvent, useId, useState } from 'react';
import { formatsFor, uploadErrorMessage, useCloudinaryUpload, validateFile } from '@/lib/uploads';

export interface UploadedFile {
  url: string;
  publicId: string;
  name: string;
  type?: string;
}

/**
 * Picks and uploads attachments (JPG, PNG, WebP, PDF; 5 MB each) for requirements and
 * messages. Signed-in users only: the signature scopes uploads to their own folder.
 */
export function AttachmentPicker({
  value,
  onChange,
  max = 5,
  purpose = 'attachment',
  label = 'Attachments',
  hint = `Up to ${max} files: JPG, PNG, WebP or PDF, 5 MB each.`,
}: {
  value: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
  max?: number;
  purpose?: MediaPurpose;
  label?: string;
  hint?: string;
}) {
  const inputId = useId();
  const upload = useCloudinaryUpload(purpose);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const formats = formatsFor(purpose);
  const busy = Object.keys(progress).length > 0;

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])].slice(0, max - value.length);
    event.target.value = '';
    setError(null);
    const valid = files.filter((file) => {
      const problem = validateFile(file, purpose);
      if (problem) setError(problem);
      return !problem;
    });

    let current = value;
    for (const file of valid) {
      const key = `${file.name}-${file.size}-${file.lastModified}`;
      setProgress((p) => ({ ...p, [key]: 0 }));
      try {
        const uploaded = await upload(file, (percent) =>
          setProgress((p) => ({ ...p, [key]: percent })),
        );
        current = [
          ...current,
          { ...uploaded, name: file.name.slice(0, 120), type: file.type || undefined },
        ];
        onChange(current);
      } catch (cause) {
        setError(uploadErrorMessage(cause));
      } finally {
        setProgress(({ [key]: _done, ...rest }) => rest);
      }
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-navy">{label}</span>
      {value.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {value.map((file) => (
            <li
              key={file.publicId}
              className="flex items-center gap-3 rounded-control px-3 py-2 shadow-neu-raised-sm"
            >
              <FileText aria-hidden="true" className="size-4 shrink-0 text-teal" />
              <a
                href={file.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 truncate text-sm text-brand-strong underline"
              >
                {file.name}
              </a>
              <IconButton
                label={`Remove ${file.name}`}
                icon={<X />}
                size="sm"
                variant="ghost"
                onClick={() => onChange(value.filter((f) => f.publicId !== file.publicId))}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {Object.entries(progress).map(([key, percent]) => (
        <div key={key} className="flex items-center gap-3 text-sm text-muted">
          <span className="w-24 shrink-0">Uploading…</span>
          <progress
            value={percent}
            max={100}
            aria-label="Upload progress"
            className="h-2 flex-1 accent-brand-strong"
          />
          <span className="w-10 text-right">{percent}%</span>
        </div>
      ))}
      {value.length < max ? (
        <label
          htmlFor={inputId}
          className={cn(
            'flex cursor-pointer items-center justify-center gap-2 rounded-control border border-dashed border-edge px-4 py-4 text-sm text-teal transition-shadow hover:shadow-neu-raised-sm',
            'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand',
            busy && 'pointer-events-none opacity-60',
          )}
        >
          <Paperclip aria-hidden="true" className="size-4" />
          Add files
          <input
            id={inputId}
            type="file"
            multiple
            accept={formats.map((f) => `.${f}`).join(',')}
            className="sr-only"
            onChange={(event) => void pick(event)}
            disabled={busy}
          />
        </label>
      ) : null}
      <p className="text-xs text-muted">{hint}</p>
      {error ? (
        <p role="alert" className="text-sm text-danger-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}
