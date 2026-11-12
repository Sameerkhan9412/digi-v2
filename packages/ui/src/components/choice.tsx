'use client';

import { Check } from 'lucide-react';
import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import { cn } from '../cn';

/* ───────────── Checkbox ───────────── */

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type' | 'className'> {
  label: ReactNode;
  description?: ReactNode;
  className?: string;
}

/** Native checkbox (keyboard + screen reader for free) with a neumorphic box. */
export function Checkbox({ label, description, className, id, ...props }: CheckboxProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const descriptionId = description ? `${inputId}-description` : undefined;
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <span className="relative mt-0.5 inline-flex size-5 shrink-0">
        <input
          id={inputId}
          type="checkbox"
          aria-describedby={descriptionId}
          className="peer absolute inset-0 size-5 cursor-pointer opacity-0"
          {...props}
        />
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none size-5 rounded-md border border-edge bg-surface shadow-neu-inset transition-colors duration-150',
            'peer-checked:border-brand-strong peer-checked:bg-brand-strong peer-checked:shadow-none',
            'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand',
            'peer-disabled:opacity-60',
          )}
        />
        <Check
          aria-hidden="true"
          strokeWidth={3}
          className="pointer-events-none absolute left-0.5 top-0.5 size-4 text-white opacity-0 peer-checked:opacity-100"
        />
      </span>
      <span className="flex flex-col">
        <label htmlFor={inputId} className="cursor-pointer text-[15px] text-navy">
          {label}
        </label>
        {description ? (
          <span id={descriptionId} className="text-sm text-muted">
            {description}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/* ───────────── Radio group ───────────── */

export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps {
  legend: string;
  name: string;
  options: RadioOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  orientation?: 'vertical' | 'horizontal';
  error?: string | null;
  className?: string;
}

export function RadioGroup({
  legend,
  name,
  options,
  value,
  defaultValue,
  onChange,
  orientation = 'vertical',
  error,
  className,
}: RadioGroupProps) {
  const groupId = useId();
  const [internal, setInternal] = useState(defaultValue);
  const selected = value ?? internal;
  return (
    <fieldset
      className={cn('flex flex-col gap-2', className)}
      aria-describedby={error ? `${groupId}-error` : undefined}
    >
      <legend className="mb-1 text-sm font-medium text-navy">{legend}</legend>
      <div
        className={cn('flex gap-3', orientation === 'vertical' ? 'flex-col' : 'flex-wrap gap-x-6')}
      >
        {options.map((option) => {
          const optionId = `${groupId}-${option.value}`;
          return (
            <div key={option.value} className="flex items-start gap-3">
              <span className="relative mt-0.5 inline-flex size-5 shrink-0">
                <input
                  id={optionId}
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={selected === option.value}
                  disabled={option.disabled}
                  onChange={() => {
                    setInternal(option.value);
                    onChange?.(option.value);
                  }}
                  className="peer absolute inset-0 size-5 cursor-pointer opacity-0"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none size-5 rounded-full border border-edge bg-surface shadow-neu-inset',
                    'peer-checked:border-brand-strong peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand',
                    'peer-disabled:opacity-60',
                  )}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[5px] top-[5px] size-2.5 rounded-full bg-brand-strong opacity-0 peer-checked:opacity-100"
                />
              </span>
              <span className="flex flex-col">
                <label htmlFor={optionId} className="cursor-pointer text-[15px] text-navy">
                  {option.label}
                </label>
                {option.description ? (
                  <span className="text-sm text-muted">{option.description}</span>
                ) : null}
              </span>
            </div>
          );
        })}
      </div>
      {error ? (
        <p id={`${groupId}-error`} className="text-sm text-danger-strong">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/* ───────────── Switch ───────────── */

export interface SwitchProps {
  label: string;
  description?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** Toggle switch: `role="switch"` button, inset track with a raised thumb. */
export function Switch({
  label,
  description,
  checked,
  defaultChecked = false,
  onChange,
  disabled,
  className,
}: SwitchProps) {
  const id = useId();
  const [internal, setInternal] = useState(defaultChecked);
  const on = checked ?? internal;
  return (
    <div className={cn('flex items-center justify-between gap-4', className)}>
      <span className="flex flex-col">
        <span id={`${id}-label`} className="text-[15px] text-navy">
          {label}
        </span>
        {description ? (
          <span id={`${id}-description`} className="text-sm text-muted">
            {description}
          </span>
        ) : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-description` : undefined}
        disabled={disabled}
        onClick={() => {
          setInternal(!on);
          onChange?.(!on);
        }}
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border shadow-neu-inset transition-colors duration-200 ease-neu disabled:opacity-60',
          on ? 'border-brand-strong bg-brand-strong' : 'border-edge bg-surface',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'inline-block size-5 rounded-full bg-surface shadow-neu-raised-sm transition-transform duration-200 ease-neu',
            on ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </button>
    </div>
  );
}
