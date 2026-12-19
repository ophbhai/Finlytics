import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  moduleName?: string;
  resetKey?: string | number;
  compact?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      showDetails: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.moduleName ?? 'Module'}]`, error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, showDetails: false });
    }
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, error: null, showDetails: false });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { moduleName = 'Module', compact = false } = this.props;
    const { error, showDetails } = this.state;
    const message = error?.message || 'Unexpected rendering error.';

    return (
      <div
        role="alert"
        className={`rounded-lg border border-rose-500/35 bg-[var(--bg-surface)] text-[var(--text-primary)] ${
          compact ? 'p-3' : 'p-5 my-2'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-500 shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-semibold leading-tight text-[var(--text-primary)]">
                {moduleName} encountered a rendering issue
              </h3>
              <p className="mt-1 text-[11.5px] text-[var(--text-muted)] leading-relaxed">
                This module was isolated so the rest of your Finlytics terminal stays responsive.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={this.handleReload}
            aria-label={`Reload ${moduleName}`}
            className="btn btn-icon-spin btn-tactile-press text-xs py-1.5 px-3 inline-flex items-center gap-1.5 shrink-0 border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] rounded-md cursor-pointer"
          >
            <span className="spin-glyph" aria-hidden="true">
              <RotateCcw className="w-3.5 h-3.5" />
            </span>
            <span>Reload Module</span>
          </button>
        </div>

        <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
          <button
            type="button"
            onClick={() => this.setState((s) => ({ showDetails: !s.showDetails }))}
            aria-expanded={showDetails}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {showDetails ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Technical details
          </button>
          {showDetails && (
            <pre className="mt-2 max-h-40 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2.5 text-[10.5px] font-mono text-rose-500/90 whitespace-pre-wrap break-words">
              {message}
              {error?.stack ? `\n\n${error.stack}` : ''}
            </pre>
          )}
        </div>
      </div>
    );
  }
}
