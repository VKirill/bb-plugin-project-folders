import {
  Component,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { clientErrorRpc } from "../contract";

type Report = (error: unknown, info: ErrorInfo) => void;

type BoundaryProps = { report: Report; children: ReactNode };

/**
 * Catches a crash inside one surface and renders nothing in its place. BB's
 * own boundary would show "plugin project-folders crashed" in the composer
 * and keep the surface off for the whole session; these surfaces only add a
 * convenience to BB's composer, so the composer is better off without them.
 */
class SlotBoundary extends Component<BoundaryProps, { crashed: boolean }> {
  state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    try {
      this.props.report(error, info);
    } catch {
      // Reporting is best effort; the surface is already out of the way.
    }
  }
  render() {
    return this.state.crashed ? null : this.props.children;
  }
}

const clip = (value: string | undefined, max: number) =>
  value === undefined ? undefined : value.slice(0, max);

/** The report sent for a crash, trimmed to what the server accepts. */
export function crashReport(surface: string, error: unknown, info: ErrorInfo) {
  const err = error instanceof Error ? error : null;
  return {
    surface: surface.slice(0, 100),
    message: (err ? `${err.name}: ${err.message}` : String(error)).slice(
      0,
      2_000,
    ),
    stack: clip(err?.stack, 8_000),
    componentStack: clip(info.componentStack ?? undefined, 8_000),
    userAgent: clip(
      typeof navigator === "undefined" ? undefined : navigator.userAgent,
      500,
    ),
    url: clip(
      typeof location === "undefined" ? undefined : location.pathname,
      500,
    ),
  };
}

/**
 * Wraps a slot component so its crash is caught, logged on the server
 * (`bb plugin logs project-folders`), and hidden from the composer.
 */
export function guardSlot<P extends object>(
  surface: string,
  Inner: ComponentType<P>,
): ComponentType<P> {
  function Guarded(props: P) {
    const rpc = useRpc<typeof clientErrorRpc>();
    const report: Report = (error, info) => {
      console.warn(`[project-folders] ${surface} crashed`, error);
      void rpc
        .call("client_error_report", crashReport(surface, error, info))
        .catch(() => undefined);
    };
    return (
      <SlotBoundary report={report}>
        <Inner {...props} />
      </SlotBoundary>
    );
  }
  Guarded.displayName = `Guarded(${surface})`;
  return Guarded;
}
