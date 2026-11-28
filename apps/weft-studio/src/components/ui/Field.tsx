'use client';

import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

interface FieldFrameProps {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
  required?: boolean;
  children: (ids: { inputId: string; describedBy: string | undefined }) => ReactNode;
}

/** Label + hint + error wiring shared by every input; error text is always text. */
function FieldFrame({ label, hint, error, required, children }: FieldFrameProps) {
  const hintId = useId();
  const errorId = useId();
  const inputId = useId();
  const describedBy = [hint ? hintId : undefined, error ? errorId : undefined]
    .filter(Boolean)
    .join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="type-caption uppercase text-text-secondary">
        {label}
        {required && (
          <span aria-hidden className="ml-1 text-critical">
            *
          </span>
        )}
      </label>
      {children({ inputId, describedBy })}
      {hint && (
        <p id={hintId} className="type-body-small text-text-tertiary">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="type-body-small text-critical">
          {error}
        </p>
      )}
    </div>
  );
}

const controlClasses =
  'w-full rounded-md border border-border bg-surface-raised px-3 py-2 type-body text-text-primary placeholder:text-text-tertiary transition-colors dur-micro ease-standard hover:border-border-strong focus:border-accent disabled:opacity-50';

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string; required?: boolean }
>(function Input({ label, hint, error, required, className, id, ...rest }, ref) {
  return (
    <FieldFrame label={label} hint={hint} error={error} required={required}>
      {({ inputId, describedBy }) => (
        <input
          ref={ref}
          id={id ?? inputId}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          className={`${controlClasses} h-9 py-0 ${className ?? ''}`}
          {...rest}
        />
      )}
    </FieldFrame>
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; error?: string; required?: boolean }
>(function Textarea({ label, hint, error, required, className, id, ...rest }, ref) {
  return (
    <FieldFrame label={label} hint={hint} error={error} required={required}>
      {({ inputId, describedBy }) => (
        <textarea
          ref={ref}
          id={id ?? inputId}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          className={`${controlClasses} min-h-[96px] ${className ?? ''}`}
          {...rest}
        />
      )}
    </FieldFrame>
  );
});

export { FieldFrame };

export function Checkbox({
  label,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={`inline-flex cursor-pointer items-center gap-2 type-body text-text-primary ${className ?? ''}`}>
      <input
        type="checkbox"
        className="h-4 w-4 rounded-sm border border-border-strong bg-surface-raised accent-[var(--weft-accent)]"
        {...rest}
      />
      {label}
    </label>
  );
}

export function NumberField({
  label,
  hint,
  error,
  required,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  min?: number;
  max?: number;
  step?: number | string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <FieldFrame label={label} hint={hint} error={error} required={required}>
      {({ inputId, describedBy }: { inputId: string; describedBy: string | undefined }) => (
        <input
          id={inputId}
          type="number"
          min={min}
          max={max}
          step={step}
          value={value ?? ''}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          className={`${controlClasses} h-9 py-0`}
        />
      )}
    </FieldFrame>
  );
}
