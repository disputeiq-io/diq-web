import { Component, type ReactNode } from 'react';

export interface ViewErrorBoundaryProps {
  readonly resetKey: string;
  readonly children: ReactNode;
}

interface ViewErrorBoundaryState {
  readonly errorMessage: string | null;
}

/**
 * Isolates rendering faults inside a single workspace panel so navigation across sidebar views
 * remains intact.
 */
export class ViewErrorBoundary extends Component<ViewErrorBoundaryProps, ViewErrorBoundaryState> {
  constructor(props: ViewErrorBoundaryProps) {
    super(props);
    this.state = { errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ViewErrorBoundaryState {
    return { errorMessage: error.message || 'Unexpected rendering error in active view.' };
  }

  override componentDidUpdate(prevProps: ViewErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.errorMessage !== null) {
      this.setState({ errorMessage: null });
    }
  }

  override render(): ReactNode {
    if (this.state.errorMessage !== null) {
      return (
        <section role="alert" className="diq-banner diq-banner-danger diq-banner-stack">
          <strong>View Render Error</strong>
          <p className="diq-prose" style={{ margin: 0 }}>
            {this.state.errorMessage}
          </p>
          <div>
            <button
              type="button"
              className="diq-btn diq-btn-sm diq-btn-danger-outline"
              onClick={() => {
                this.setState({ errorMessage: null });
              }}
            >
              Retry View
            </button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
