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
        <section
          role="alert"
          style={{
            border: '1px solid #b91c1c',
            borderRadius: 8,
            backgroundColor: 'rgba(185, 28, 28, 0.08)',
            padding: '1rem',
            display: 'grid',
            gap: '0.625rem',
            fontSize: '0.875rem',
          }}
        >
          <strong style={{ color: '#991b1b' }}>View Render Error</strong>
          <p style={{ margin: 0, color: '#991b1b' }}>{this.state.errorMessage}</p>
          <div>
            <button
              type="button"
              onClick={() => {
                this.setState({ errorMessage: null });
              }}
              style={{
                padding: '0.35rem 0.75rem',
                borderRadius: 6,
                border: '1px solid #b91c1c',
                backgroundColor: 'transparent',
                color: '#991b1b',
                fontWeight: 600,
                cursor: 'pointer',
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
