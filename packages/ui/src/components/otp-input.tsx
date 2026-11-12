'use client';

import { AlertCircle } from 'lucide-react';
import { type ClipboardEvent, type KeyboardEvent, useId, useRef } from 'react';
import { cn } from '../cn';

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Called once all digits are entered. */
  onComplete?: (value: string) => void;
  length?: number;
  label?: string;
  error?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/**
 * One box per digit. Supports paste, Backspace/arrow navigation, and SMS/email autofill
 * (`autocomplete="one-time-code"` on the first box).
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  label = 'Verification code',
  error,
  disabled,
  autoFocus,
  className,
}: OtpInputProps) {
  const groupId = useId();
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');

  const commit = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
    return clean;
  };

  const focus = (index: number) => refs.current[Math.max(0, Math.min(length - 1, index))]?.focus();

  const onInput = (index: number, raw: string) => {
    const typed = raw.replace(/\D/g, '');
    if (!typed) return;
    if (typed.length > 1) {
      // Autofill or fast typing: spread from this box.
      const clean = commit(value.slice(0, index) + typed);
      focus(clean.length);
      return;
    }
    const next = digits.slice();
    next[index] = typed;
    commit(next.join(''));
    focus(index + 1);
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const next = digits.slice();
      if (next[index]) {
        next[index] = '';
      } else if (index > 0) {
        next[index - 1] = '';
        focus(index - 1);
      }
      commit(next.join(''));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focus(index - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      focus(index + 1);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const clean = commit(event.clipboardData.getData('text'));
    focus(clean.length);
  };

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div
        role="group"
        aria-labelledby={`${groupId}-label`}
        aria-describedby={error ? `${groupId}-error` : undefined}
        className="flex flex-col gap-2"
      >
        <span id={`${groupId}-label`} className="text-sm font-medium text-navy">
          {label}
        </span>
        <div className="flex gap-2 sm:gap-3">
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={index === 0 ? length : 1}
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              autoFocus={autoFocus && index === 0}
              aria-label={`Digit ${index + 1} of ${length}`}
              aria-invalid={error ? true : undefined}
              disabled={disabled}
              value={digit}
              onChange={(event) => onInput(index, event.target.value)}
              onKeyDown={(event) => onKeyDown(index, event)}
              onPaste={onPaste}
              onFocus={(event) => event.target.select()}
              className={cn(
                'h-13 w-11 rounded-control border bg-surface text-center font-heading text-xl font-semibold text-navy shadow-neu-inset sm:w-12',
                error ? 'border-danger-strong' : 'border-edge',
                'disabled:opacity-60',
              )}
            />
          ))}
        </div>
      </div>
      {error ? (
        <p id={`${groupId}-error`} className="flex items-start gap-1.5 text-sm text-danger-strong">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
