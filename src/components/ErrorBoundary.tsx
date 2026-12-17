import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Keeps a render-time crash from white-screening the whole app (there is no
 * devtools console in the Android APK, so a blank page looks like dead
 * buttons). Shows the error text plus a reload button instead.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Keep visible in any attached console too.
    console.error('FileBench crashed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="bg-white border border-red-200 rounded-lg p-6 max-w-xl text-center">
            <h1 className="text-base font-semibold text-slate-900">Something went wrong</h1>
            <p className="mt-2 text-xs text-slate-500">Error details:</p>
            <pre className="mt-1 text-[11px] font-mono text-red-700 whitespace-pre-wrap break-words text-left bg-red-50 border border-red-100 rounded p-3">
              {this.state.error.message}
              {this.state.error.stack
                ? '\n\n' + this.state.error.stack.slice(0, 600)
                : ''}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
