import {
  experimental_ProviderIcon as ProviderIcon,
  type ExperimentalProviderIconProps,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Icon, type BuiltinIconName } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import { statusLabels, threadStatus } from "../../../../thread-status";
import { statusForIcon, type StatusIconBranch, type ThreadStatus } from "../models/status-icon";

const STATUS_ICONS = {
  failed: "CircleX",
  waiting: "AlertTriangle",
  working: "Refresh01",
  unread: "CircleCheck",
} as const satisfies Record<Exclude<ThreadStatus, "inactive">, BuiltinIconName>;

const INDICATOR_ONLY = {
  hasPendingInteraction: false,
  isUnread: false,
  activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0, goals: 0 },
};

export function ThreadStatusIcon({
  thread,
  ownStatus,
  branch,
  provider,
}: {
  thread: Pick<PluginSidebarThread, "providerId" | "indicator" | "indicatorLabel">;
  ownStatus: ThreadStatus;
  branch?: StatusIconBranch;
  provider?: ExperimentalProviderIconProps["provider"] & { displayName: string };
}) {
  const status = statusForIcon(ownStatus, branch);
  if (status === "inactive") {
    const name = provider?.displayName ?? thread.providerId;
    return (
      <span className="pf-provider" data-provider-id={thread.providerId} title={name} aria-label={name}>
        <ProviderIcon
          providerKind="agent"
          provider={provider ?? { id: thread.providerId }}
          className="pf-provider-icon"
        />
      </span>
    );
  }

  // BB labels describe the chat's own indicator, not hidden chats or other activity.
  const label = status === ownStatus && thread.indicatorLabel
    && threadStatus({ ...INDICATOR_ONLY, indicator: thread.indicator }) === status
    ? thread.indicatorLabel
    : t(statusLabels[status]);

  return (
    <span
      className="pf-provider"
      data-provider-id={thread.providerId}
      data-status-icon={status}
      role="img"
      title={label}
      aria-label={label}
    >
      <Icon
        name={STATUS_ICONS[status]}
        className={`pf-provider-icon pf-status-icon pf-state-${status}`}
        aria-hidden="true"
      />
    </span>
  );
}
