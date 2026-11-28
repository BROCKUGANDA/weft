'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Glyph } from '../glyph/Glyph';
import { Button } from './Button';
import { captureError, describeApiError } from '@/lib/telemetry';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Rendered name in the fallback, e.g. "Agent editor". */
  sectionName: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Page/section-level error boundary: a failing panel never crashes the shell
 * (repo rule 9). Offers recovery by re-rendering the subtree.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    captureError(error, { route: this.props.sectionName });
    console.error('[weft-studio] component stack:', info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-critical/40 bg-critical/5 px-5 py-6">
        <span className="inline-flex items-center gap-2 type-heading-3 text-critical">
          <Glyph name="states/failure" size={18} />
          {this.props.sectionName} hit an unexpected error
        </span>
        <p className="type-body-small text-text-secondary">{describeApiError(error)}</p>
        <p className="type-body-small text-text-tertiary">
          The rest of the console is unaffected. You can retry this section or navigate away.
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={this.reset} glyph="workflow/retry">
            Retry section
          </Button>
          <Button variant="ghost" onClick={() => window.location.reload()}>
            Reload console
          </Button>
        </div>
      </div>
    );
  }
}
