import { useEffect, useSyncExternalStore } from "react";
import { experimental_useSidebarThreads } from "@get-bb/plugin-sdk/app";
import {
  getAttentionSummary,
  setAttentionSummary,
  subscribeAttentionSummary,
  summarizeAttention,
} from "../models/attention";

const EMPTY_SUMMARY = { count: 0, tone: "neutral" as const };

/** Invisible overlay that keeps the footer bell badge synced with live threads. */
export function AttentionCounter() {
  const { threads } = experimental_useSidebarThreads();
  const next = summarizeAttention(threads);
  useEffect(() => {
    setAttentionSummary(next);
  }, [next.count, next.tone]);
  return null;
}

/** Bell icon with live urgency-colored numeric badge for BB's sidebar footer. */
export function AttentionBellIcon({ className }: { className?: string }) {
  const { count, tone } = useSyncExternalStore(
    subscribeAttentionSummary,
    getAttentionSummary,
    () => EMPTY_SUMMARY,
  );
  return (
    <span className={`pf-attn-bell ${className ?? ""}`} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 9.5a6 6 0 0 1 12 0c0 4.6 1.8 6.2 2.5 6.9H3.5c.7-.7 2.5-2.3 2.5-6.9z" />
        <path d="M10 19.6a2.2 2.2 0 0 0 4 0" />
      </svg>
      {count > 0 ? (
        <span className="pf-attn-bell-badge" data-tone={tone}>
          {count > 9 ? "9+" : count}
        </span>
      ) : null}
    </span>
  );
}
