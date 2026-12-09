import { useEffect, useRef, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import { statusForIndicator, statusLabels } from "../../../../thread-status";
import type { threadContextUsageRpc } from "../context-usage-contract";
import { contextUsagePercent, type ThreadContextUsage } from "../models/context-usage";
import {
  statusForIcon,
  type StatusIconBranch,
  type ThreadStatus,
} from "../models/status-icon";

function ThreadStatusGlyph({ status }: { status: ThreadStatus }) {
  if (status === "inactive") return null;
  if (status === "unread") {
    return <span className="pf-status-unread-square" aria-hidden="true" />;
  }
  if (status === "working") {
    return (
      <span className="pf-loading-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    );
  }

  const icon = status === "waiting" ? "CircleQuestion" : "CircleX";

  return (
    <Icon
      name={icon}
      className={`pf-status-icon pf-state-${status}`}
      aria-hidden="true"
    />
  );
}

function formatContextLabel(
  usage: ThreadContextUsage,
  percent: number,
): string {
  const approximate = usage.estimated ? "≈" : "";
  return `${t("Контекст")}: ${approximate}${percent}%`;
}

export function ThreadStatusIcon({
  thread,
  ownStatus,
  branch,
}: {
  thread: Pick<PluginSidebarThread, "id" | "indicator" | "indicatorLabel">;
  ownStatus: ThreadStatus;
  branch?: StatusIconBranch;
}) {
  const rpc = useRpc<typeof threadContextUsageRpc>();
  const rpcRef = useRef(rpc);
  rpcRef.current = rpc;
  const [usage, setUsage] = useState<ThreadContextUsage | null>(null);
  const status = statusForIcon(ownStatus, branch);
  // Only attach usage to a status that represents this same chat.
  const showOwnUsage =
    status === ownStatus && status !== "inactive" && status !== "unread";

  useEffect(() => {
    let active = true;
    let pending = false;

    if (!showOwnUsage) {
      setUsage(null);
      return () => {
        active = false;
      };
    }

    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await rpcRef.current.call("thread_context_usage", {
          threadId: thread.id,
        });
        if (active) setUsage(result.usage);
      } catch {
        // Keep the latest value if a background refresh briefly fails.
      } finally {
        pending = false;
      }
    };

    void refresh();
    if (status !== "working") return () => void (active = false);

    const timer = window.setInterval(() => void refresh(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showOwnUsage, status, thread.id]);

  const percent = usage ? contextUsagePercent(usage) : null;
  const statusLabel =
    status === "inactive"
      ? null
      : status === ownStatus &&
          thread.indicatorLabel &&
          statusForIndicator(thread.indicator) === status
        ? thread.indicatorLabel
        : t(statusLabels[status]);
  const contextLabel =
    showOwnUsage && usage && percent !== null
      ? formatContextLabel(usage, percent)
      : null;
  const label = [statusLabel, contextLabel].filter(Boolean).join(" · ");

  if (!label) return null;

  const angle = `${(percent ?? 0) * 3.6}deg`;

  return (
    <span
      className="pf-thread-trailing-status"
      data-status-icon={status}
      role="img"
      aria-label={label}
      title={label}
    >
      {contextLabel ? (
        <span
          className="pf-context-ring"
          style={{ "--pf-context-angle": angle } as React.CSSProperties}
          aria-hidden="true"
        >
          <span className="pf-context-center">
            {status !== "working" && (
              <span className="pf-context-status-glyph">
                <ThreadStatusGlyph status={status} />
              </span>
            )}
          </span>
        </span>
      ) : (
        <ThreadStatusGlyph status={status} />
      )}
    </span>
  );
}
