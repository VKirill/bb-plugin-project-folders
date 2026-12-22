import type { z } from "zod";
import type { clientErrorRpc } from "../contract";

export type ClientErrorReport = z.infer<
  (typeof clientErrorRpc)["client_error_report"]["input"]
>;

/** At most this many reports per window, so a crash loop cannot flood the log. */
const MAX_REPORTS = 20;
const WINDOW_MS = 60_000;

/**
 * Writes browser-side crashes into the plugin log. The limiter is shared by
 * every client: a crashing surface re-reports on each remount, and the log is
 * only useful while it still holds the first, most telling reports.
 */
export function createClientErrorReporter(
  log: (message: string) => void,
  now: () => number = Date.now,
) {
  let windowStart = 0;
  let count = 0;
  return (report: ClientErrorReport): { logged: boolean } => {
    const t = now();
    if (t - windowStart >= WINDOW_MS) {
      windowStart = t;
      count = 0;
    }
    if (count >= MAX_REPORTS) return { logged: false };
    count += 1;
    const lines = [
      `UI crash in ${report.surface}: ${report.message}`,
      report.url ? `url: ${report.url}` : "",
      report.userAgent ? `userAgent: ${report.userAgent}` : "",
      report.stack ? `stack:\n${report.stack}` : "",
      report.componentStack
        ? `componentStack:\n${report.componentStack.trim()}`
        : "",
    ].filter(Boolean);
    log(lines.join("\n"));
    return { logged: true };
  };
}
