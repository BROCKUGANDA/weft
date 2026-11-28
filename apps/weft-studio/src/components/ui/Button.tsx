'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';

type Variant = 'primary' | 'secondary' | 'ghost' | 'destructive';
type Size = 'sm' | 'md' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Optional leading glyph from the WEFT family. */
  glyph?: string;
  loading?: boolean;
  children?: ReactNode;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-accent text-background hover:brightness-110 border border-transparent',
  secondary:
    'bg-surface-raised text-text-primary border border-border hover:border-border-strong hover:bg-surface-overlay',
  ghost:
    'bg-transparent text-text-secondary border border-transparent hover:text-text-primary hover:bg-surface-raised',
  destructive:
    'bg-critical text-background border border-transparent hover:brightness-110',
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-7 px-2.5 type-body-small gap-1.5',
  md: 'h-9 px-4 type-body gap-2',
  icon: 'h-9 w-9 justify-center',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', glyph, loading, disabled, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled ?? loading}
      className={`inline-flex items-center rounded-md font-sans transition-all dur-micro ease-standard disabled:cursor-not-allowed disabled:opacity-45 ${variantClasses[variant]} ${sizeClasses[size]} ${className ?? ''}`}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden
          className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent"
        />
      ) : (
        glyph && <Glyph name={glyph} size={15} />
      )}
      {children}
    </button>
  );
});
