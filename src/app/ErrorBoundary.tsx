import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Card } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';

/**
 * Top-level error boundary.
 *
 * Users never see a stack trace or a raw IndexedDB message. They see what
 * happened to *their data* (nothing), and what to do next. The technical
 * detail is available behind a disclosure for when something needs reporting.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null; info: string }
> {
  override state = { error: null as Error | null, info: '' };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ info: info.componentStack ?? '' });
    // Kept in the console for debugging; never surfaced raw in the UI.
    console.error('[Anaja] Unhandled error', error, info);
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg p-5">
        <Card className="w-full max-w-md">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-danger/12 text-danger">
            <Icon name="alert" size={22} />
          </div>
          <h1 className="text-lg font-semibold">Something went wrong on this screen</h1>
          <p className="mt-2 text-[0.9rem] leading-relaxed text-ink-2">
            Your data is safe — everything is stored on this device and nothing was lost. Reloading
            usually fixes it.
          </p>
          <div className="mt-4 flex gap-2">
            <Button block variant="primary" onClick={() => window.location.reload()}>
              Reload
            </Button>
            <Button
              block
              onClick={() => {
                this.setState({ error: null, info: '' });
                window.location.hash = '';
                window.history.pushState({}, '', '/');
                window.location.reload();
              }}
            >
              Go home
            </Button>
          </div>
          <details className="mt-4">
            <summary className="cursor-pointer text-[0.78rem] text-ink-3">Technical detail</summary>
            <pre className="mt-2 max-h-40 overflow-auto rounded-sm bg-surface-2 p-2 text-[0.7rem] text-ink-3">
              {error.message}
              {this.state.info}
            </pre>
          </details>
        </Card>
      </div>
    );
  }
}
