'use client';

import { forwardRef, type ReactNode, type SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label: string;
  options: SelectOption[];
  hint?: ReactNode;
  error?: string;
  hideLabel?: boolean;
}

/** Native select for free keyboard + screen-reader behavior. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, options, hint, error, hideLabel, className, id, ...rest },
  ref,
) {
  const inputId = id ?? `sel-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className={`type-caption uppercase text-text-secondary ${hideLabel ? 'sr-only' : ''}`}
      >
        {label}
      </label>
      <select
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`h-9 rounded-md border border-border bg-surface-raised px-2.5 type-body text-text-primary transition-colors dur-micro ease-standard hover:border-border-strong focus:border-accent ${className ?? ''}`}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint && (
        <p id={`${inputId}-hint`} className="type-body-small text-text-tertiary">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} role="alert" className="type-body-small text-critical">
          {error}
        </p>
      )}
    </div>
  );
});
