'use client';

/**
 * Client providers for the whole console: data layer, session, tenant,
 * theme, toasts and the unsaved-change guard. Order matters: Toast and Query
 * wrap everything so any provider can raise toasts.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { SessionProvider } from '@/lib/auth/session-context';
import { TenantProvider } from '@/components/shell/tenant-context';
import { ThemeProvider } from '@/lib/theme';
import { ToastProvider } from '@/components/ui/Toast';
import { UnsavedGuardProvider } from '@/lib/sync/unsaved-changes';
import { WeftApiError } from '@/lib/api/client';

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        // Retry policy mirrors the API's own error envelope: only retry what the
        // server (or the network) marked retryable.
        retry: (failureCount, error) => {
          if (error instanceof WeftApiError) {
            return error.retryable && failureCount < 2;
          }
          // Network failures (backend unreachable) get one retry.
          return failureCount < 1;
        },
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <SessionProvider>
            <TenantProvider>
              <UnsavedGuardProvider>{children}</UnsavedGuardProvider>
            </TenantProvider>
          </SessionProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
