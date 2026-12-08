import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      let friendlyMessage = 'Something went wrong while loading the page. Please reload and try again.';
      if (this.state.message.includes('Quota exceeded')) {
        friendlyMessage =
          'Cloud database daily quota was reached. It resets at midnight Pacific Time.';
      } else if (this.state.message.includes('Missing or insufficient permissions')) {
        friendlyMessage =
          'You do not have permission for this cloud database action. Please sign in with the authorized admin Google account.';
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
          <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-6 text-center space-y-3">
            <h1 className="font-display text-lg font-bold text-slate-900">
              EPB Accounts — Unable to Complete Request
            </h1>
            <p className="text-sm text-slate-600">{friendlyMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center rounded-lg bg-[#006A4E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#005740] cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
