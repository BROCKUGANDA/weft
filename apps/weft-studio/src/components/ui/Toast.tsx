'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Glyph } from '../glyph/Glyph';
import type { BadgeTone } from './Badge';

/**
 * Toast notifications with an aria-live region. Tones always pair glyph + text.
 */
export interface ToastInput {
  title: string;
  description?: string;
  tone?: 'info' | 'success' | 'warning' | 'error';
  correlationId?: string;
}

interface ToastItem extends ToastInput {
  id: number;
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const toneMeta: Record<NonNullable<ToastInput['tone']>, { tone: BadgeTone; glyph: string }> = {
  info: { tone: 'accent', glyph: 'states/processing' },
  success: { tone: 'success', glyph: 'states/success' },
  warning: { tone: 'warning', glyph: 'states/warning' },
  error: { tone: 'critical', glyph: 'states/failure' },
};

const toneClasses: Record<BadgeTone, string> = {
  accent: 'text-accent border-accent/40',
  success: 'text-success border-success/40',
  warning: 'text-warning border-warning/40',
  critical: 'text-critical border-critical/40',
  blocked: 'text-blocked border-blocked/40',
  offline: 'text-offline border-offline/40',
  neutral: 'text-text-secondary border-border',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const showToast = useCallback((toast: ToastInput) => {
    const id = nextId.current++;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6_000);
  }, []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => {
          const meta = toneMeta[toast.tone ?? 'info'];
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-surface-overlay px-3.5 py-3 shadow-lg ${toneClasses[meta.tone]}`}
            >
              <Glyph name={meta.glyph} size={16} className="mt-0.5" />
              <div className="min-w-0">
                <p className="type-body-small font-medium text-text-primary">{toast.title}</p>
                {toast.description && (
                  <p className="type-body-small text-text-secondary">{toast.description}</p>
                )}
                {toast.correlationId && (
                  <p className="type-diagnostic mt-1 font-mono text-text-tertiary">
                    correlation: {toast.correlationId}
                  </p>
                )}
              </div>
              <button
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="ml-auto text-text-tertiary hover:text-text-primary"
              >
                <Glyph name="states/cancelled" size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
