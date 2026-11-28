'use client';

/**
 * Unsaved-change guard.
 *
 * Providers register a dirty flag; the guard
 *  1. blocks tab close/reload with `beforeunload` (required by browsers), and
 *  2. intercepts in-shell navigation by wrapping the router push: navigation
 *     renders a confirmation dialog instead of silently discarding edits.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogBody, DialogFooter, DialogHeader } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';

export type DirtyState = 'clean' | 'dirty' | 'conflict';

interface UnsavedGuardValue {
  dirty: DirtyState;
  setDirty: (state: DirtyState) => void;
  /** Attempt an in-app navigation; returns false when the guard intercepted it. */
  guardedPush: (href: string) => boolean;
  confirmNavigation: () => void;
  cancelNavigation: () => void;
  pendingHref: string | null;
}

const UnsavedGuardContext = createContext<UnsavedGuardValue | null>(null);

export function UnsavedGuardProvider({ children }: { children: ReactNode }) {
  const [dirty, setDirty] = useState<DirtyState>('clean');
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const router = useRouter();

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current === 'clean') return;
      event.preventDefault();
      // Chrome requires returnValue to be set.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const guardedPush = useCallback(
    (href: string) => {
      if (dirtyRef.current === 'clean') {
        router.push(href);
        return true;
      }
      setPendingHref(href);
      return false;
    },
    [router],
  );

  const confirmNavigation = useCallback(() => {
    if (pendingHref) router.push(pendingHref);
    setPendingHref(null);
    setDirty('clean');
  }, [pendingHref, router]);

  const cancelNavigation = useCallback(() => setPendingHref(null), []);

  const value = useMemo(
    () => ({ dirty, setDirty, guardedPush, confirmNavigation, cancelNavigation, pendingHref }),
    [dirty, guardedPush, confirmNavigation, cancelNavigation, pendingHref],
  );

  return (
    <UnsavedGuardContext.Provider value={value}>
      {children}
      <Dialog
        open={pendingHref !== null}
        onClose={cancelNavigation}
        labelledBy="weft-unsaved-title"
      >
        <DialogHeader title="Unsaved changes" titleId="weft-unsaved-title" onClose={cancelNavigation} />
        <DialogBody>
          <p id="weft-unsaved-title" className="text-body text-text-primary">
            This editor has unsaved changes. Navigating away now discards them.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={cancelNavigation}>
            Keep editing
          </Button>
          <Button variant="destructive" onClick={confirmNavigation}>
            Discard and leave
          </Button>
        </DialogFooter>
      </Dialog>
    </UnsavedGuardContext.Provider>
  );
}

export function useUnsavedGuard(): UnsavedGuardValue {
  const ctx = useContext(UnsavedGuardContext);
  if (!ctx) throw new Error('useUnsavedGuard must be used inside <UnsavedGuardProvider>');
  return ctx;
}
