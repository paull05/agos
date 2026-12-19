import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('AGOS Application Error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0E0E10] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#111113] border border-white/[0.08] rounded-xl p-8">
            <h1 className="text-xl font-semibold text-white">
              System Recovery Notice
            </h1>
            <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
              An operational exception interrupted this view. You can safely reset the interface without losing your saved cloud workspace records.
            </p>
            <p className="mt-4 p-3 bg-[#09090B] border border-white/[0.07] rounded-lg text-xs font-mono text-zinc-300 break-all">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="mt-6 px-4 py-2 text-sm font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
