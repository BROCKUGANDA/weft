import type { HTMLAttributes, ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-lg border border-border bg-surface ${className ?? ''}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  glyph,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  glyph?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
      <div className="flex items-start gap-2.5">
        {glyph && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-raised text-accent">
            <Glyph name={glyph} size={15} />
          </span>
        )}
        <div>
          <h3 className="type-heading-3 text-text-primary">{title}</h3>
          {subtitle && <p className="type-body-small text-text-secondary">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`px-4 py-3.5 ${className ?? ''}`} {...rest}>
      {children}
    </div>
  );
}

export function CardFooter({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`border-t border-border px-4 py-3 ${className ?? ''}`} {...rest}>
      {children}
    </div>
  );
}
