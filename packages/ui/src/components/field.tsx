'use client';

import { AlertCircle, ChevronDown } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId } from 'react';
import { cn } from '../cn';

interface FieldOwnProps {
  label: string;
  /** Visually hide the label (still read by screen readers), e.g. inside a search bar. */
  hideLabel?: boolean;
  hint?: ReactNode;
  /** Error text. Shown with an icon, red border and aria-invalid (never colour alone). */
  error?: string | null;
  className?: string;
}

interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

function useFieldIds(id?: string) {
  const generated = useId();
  const controlId = id ?? generated;
  return { controlId, hintId: `${controlId}-hint`, errorId: `${controlId}-error` };
}

function FieldShell({
  label,
  hideLabel,
  hint,
  error,
  className,
  required,
  controlId,
  hintId,
  errorId,
  children,
}: FieldOwnProps & {
  required?: boolean;
  controlId: string;
  hintId: string;
  errorId: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={controlId}
        className={cn('text-sm font-medium text-navy', hideLabel && 'sr-only')}
      >
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-0.5 text-danger-strong">
            *
          </span>
        ) : null}
      </label>
      {children}
      {hint && !error ? (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-danger-strong">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

function controlProps(
  ids: ReturnType<typeof useFieldIds>,
  hint: ReactNode,
  error?: string | null,
): FieldControlProps {
  const describedBy = [error ? ids.errorId : null, hint && !error ? ids.hintId : null]
    .filter(Boolean)
    .join(' ');
  return {
    id: ids.controlId,
    ...(describedBy ? { 'aria-describedby': describedBy } : {}),
    ...(error ? { 'aria-invalid': true as const } : {}),
  };
}

/**
 * Inputs keep a 1px border in addition to the inset shadow (accessibility guard-rail 3).
 * `edge` is 3.2:1 against the surface so the control boundary passes WCAG 1.4.11.
 */
export const controlBase =
  'w-full rounded-control border bg-surface text-navy shadow-neu-inset placeholder:text-muted ' +
  'transition-colors duration-150 ease-neu disabled:cursor-not-allowed disabled:opacity-60';

const borderFor = (error?: string | null) => (error ? 'border-danger-strong' : 'border-edge');

export interface InputProps extends Omit<ComponentProps<'input'>, 'className'>, FieldOwnProps {
  leftIcon?: ReactNode;
  inputClassName?: string;
}

export function Input({
  label,
  hideLabel,
  hint,
  error,
  className,
  inputClassName,
  leftIcon,
  id,
  required,
  ...props
}: InputProps) {
  const ids = useFieldIds(id);
  return (
    <FieldShell {...{ label, hideLabel, hint, error, className, required }} {...ids}>
      <div className="relative">
        {leftIcon ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted [&>svg]:size-5"
          >
            {leftIcon}
          </span>
        ) : null}
        <input
          {...controlProps(ids, hint, error)}
          required={required}
          className={cn(
            controlBase,
            borderFor(error),
            'h-11 px-4',
            leftIcon ? 'pl-11' : null,
            inputClassName,
          )}
          {...props}
        />
      </div>
    </FieldShell>
  );
}

export interface TextareaProps
  extends Omit<ComponentProps<'textarea'>, 'className'>, FieldOwnProps {
  textareaClassName?: string;
}

export function Textarea({
  label,
  hideLabel,
  hint,
  error,
  className,
  textareaClassName,
  id,
  required,
  rows = 4,
  ...props
}: TextareaProps) {
  const ids = useFieldIds(id);
  return (
    <FieldShell {...{ label, hideLabel, hint, error, className, required }} {...ids}>
      <textarea
        {...controlProps(ids, hint, error)}
        required={required}
        rows={rows}
        className={cn(
          controlBase,
          borderFor(error),
          'min-h-24 px-4 py-3 leading-relaxed',
          textareaClassName,
        )}
        {...props}
      />
    </FieldShell>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<ComponentProps<'select'>, 'className' | 'children'>, FieldOwnProps {
  options: SelectOption[];
  placeholder?: string;
  selectClassName?: string;
}

/** Native select: best keyboard, screen-reader and mobile support. */
export function Select({
  label,
  hideLabel,
  hint,
  error,
  className,
  selectClassName,
  options,
  placeholder,
  id,
  required,
  ...props
}: SelectProps) {
  const ids = useFieldIds(id);
  return (
    <FieldShell {...{ label, hideLabel, hint, error, className, required }} {...ids}>
      <div className="relative">
        <select
          {...controlProps(ids, hint, error)}
          required={required}
          className={cn(
            controlBase,
            borderFor(error),
            'h-11 appearance-none pl-4 pr-10',
            selectClassName,
          )}
          {...props}
        >
          {placeholder ? (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          ) : null}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-teal"
        />
      </div>
    </FieldShell>
  );
}
