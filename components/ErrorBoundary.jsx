"use client";

import { Component, createElement, isValidElement, useState, useCallback } from "react";
import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * ErrorBoundary
 * -------------
 * A reusable React Error Boundary component that catches JavaScript errors
 * anywhere in the child component tree, logs them to a remote telemetry
 * service, and displays a branded fallback UI instead of a white screen.
 *
 * Per Section 6.1 requirements:
 * - Wraps major routes and component subtrees
 * - Shows branded error card with non-technical message
 * - Provides "Reload" and "Report Issue" actions
 * - Logs to remote telemetry with breadcrumbs
 *
 * @param {Object} props
 * @param {React.ReactNode} props.children - Child components to wrap
 * @param {string} props.fallbackMessage - User-facing error message (non-technical)
 * @param {string} props.componentName - Name for logging (e.g., "GuidedCaptureViewer")
 * @param {Function} [props.onError] - Optional callback for custom error handling
 * @param {React.ReactNode} [props.fallback] - Custom fallback UI (replaces default)
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    // Log to remote telemetry service
    this.logError(error, errorInfo);

    this.setState({ errorInfo });
  }

  logError = (error, errorInfo) => {
    const { componentName } = this.props;

    // Build breadcrumbs from component stack
    const breadcrumbs = errorInfo?.componentStack
      ? errorInfo.componentStack
          .split("\n")
          .filter((line) => line.trim())
          .slice(0, 5)
      : [];

    // Console log for development
    console.error(`[ErrorBoundary] ${componentName}:`, {
      message: error?.message,
      stack: error?.stack,
      componentStack: errorInfo?.componentStack,
      timestamp: new Date().toISOString(),
    });

    // TODO: Wire to remote telemetry service (Sentry, etc.)
    // Example:
    // Sentry.captureException(error, {
    //   extra: {
    //     componentName,
    //     breadcrumbs,
    //     componentStack: errorInfo?.componentStack,
    //   },
    // });
  };

  handleReload = () => {
    // Per §6.1: The "Reload" button reloads the page to recover.
    if (typeof window !== "undefined") {
      window.location.reload();
    } else {
      this.setState({ hasError: false, error: null, errorInfo: null });
    }
  };

  handleReportIssue = () => {
    const { error, componentName } = this.state;
    const subject = encodeURIComponent(`Issue in ${componentName}`);
    const body = encodeURIComponent(
      `Component: ${componentName}\n` +
        `Error: ${error?.message}\n` +
        `Time: ${new Date().toISOString()}\n\n` +
        `Please describe what you were doing:`
    );
    window.open(`mailto:support@livnest360.com?subject=${subject}&body=${body}`);
  };

  render() {
    const { hasError, error } = this.state;
    const { children, fallbackMessage, componentName, fallback } = this.props;

    if (hasError) {
      // Custom fallback UI
      if (fallback) {
        // Check function (render-prop) BEFORE isValidElement. A render-prop
        // function passes neither check, so without this ordering a string
        // fallback ("My error message") would be called as a function and
        // throw — that's the bug.
        if (typeof fallback === "function") {
          return fallback({
            error,
            resetError: this.handleReload,
          });
        }
        if (isValidElement(fallback)) {
          return fallback;
        }
        // Non-element, non-function fallback (string, number, etc.) —
        // render it as-is so we don't crash.
        return fallback;
      }

      // Default branded error card
      return (
        <div className="flex min-h-[200px] w-full items-center justify-center p-6">
          <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-red-500/30 bg-red-950/20 p-6 text-center backdrop-blur-md">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/20">
              <ShieldAlert className="h-6 w-6 text-red-400" />
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-white">
                Something went wrong
              </h2>
              <p className="text-sm text-white/70">
                {fallbackMessage ||
                  "An unexpected error occurred. Your data is safe."}
              </p>
            </div>

            {process.env.NODE_ENV === "development" && error && (
              <details className="w-full text-left">
                <summary className="cursor-pointer text-xs text-white/50 hover:text-white/70">
                  Technical details
                </summary>
                <pre className="mt-2 max-h-32 overflow-auto rounded bg-black/50 p-2 text-[10px] text-red-300">
                  {error.message}
                  {error.stack && `\n${error.stack}`}
                </pre>
              </details>
            )}

            <div className="flex gap-3">
              <button
                onClick={this.handleReload}
                className={cn(
                  "flex items-center gap-2 rounded-full px-4 py-2",
                  "bg-white text-black text-sm font-medium",
                  "transition-opacity hover:opacity-90"
                )}
              >
                <RefreshCw className="h-4 w-4" />
                Reload
              </button>

              <button
                onClick={this.handleReportIssue}
                className={cn(
                  "flex items-center gap-2 rounded-full border border-white/20 px-4 py-2",
                  "text-sm text-white/70 transition-colors",
                  "hover:text-white hover:border-white/40"
                )}
              >
                <AlertTriangle className="h-4 w-4" />
                Report Issue
              </button>
            </div>
          </div>
        </div>
      );
    }

    return children;
  }
}

/**
 * createErrorBoundary HOC
 * ----------------------
 * Wraps a component with ErrorBoundary, useful for route-level boundaries.
 *
 * @param {React.ComponentType} WrappedComponent
 * @param {string} componentName
 * @param {string} fallbackMessage
 */
export function withErrorBoundary(
  WrappedComponent,
  componentName,
  fallbackMessage
) {
  const WithErrorBoundary = (props) =>
    createElement(
      ErrorBoundary,
      { componentName, fallbackMessage },
      createElement(WrappedComponent, props)
    );

  WithErrorBoundary.displayName = `withErrorBoundary(${componentName})`;
  return WithErrorBoundary;
}

/**
 * useErrorHandler hook
 * --------------------
 * Allows functional components to programmatically trigger the error boundary.
 * Useful for catching errors in async operations or callbacks.
 *
 * @param {string} componentName - Name for logging
 */
export function useErrorHandler(componentName = "Component") {
  const [error, setError] = useState(null);

  const handleError = useCallback(
    (err) => {
      console.error(`[${componentName}] Error:`, err);
      // In a real implementation, log to telemetry
      setError(err);
    },
    [componentName]
  );

  const resetError = useCallback(() => {
    setError(null);
  }, []);

  // If an error is set, throw it during render so the nearest
  // ErrorBoundary catches it (per §6.1).
  if (error) {
    throw error;
  }

  return { error, handleError, resetError };
}

export default ErrorBoundary;
