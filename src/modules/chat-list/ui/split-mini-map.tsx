import type { PluginSidebarSplitPane } from "@get-bb/plugin-sdk/app";
import { t } from "../../../../i18n";

export interface SplitMiniMapProps {
  panes: readonly PluginSidebarSplitPane[];
  className?: string;
}

export function SplitMiniMap({ panes, className }: SplitMiniMapProps) {
  if (panes.length <= 1) return null;
  const label = t("Открыто в разделённом окне");
  return (
    <span
      className={className ? `pf-split-minimap ${className}` : "pf-split-minimap"}
      role="img"
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true">
        {panes.map((pane) => {
          const x = pane.rect.x * 16 + 1;
          const y = pane.rect.y * 10 + 1;
          const width = Math.max(2, pane.rect.width * 16 - 1);
          const height = Math.max(2, pane.rect.height * 10 - 1);
          return (
            <rect
              key={pane.paneId}
              x={x}
              y={y}
              width={width}
              height={height}
              rx={1}
              className={
                "pf-split-pane" +
                (pane.isMe ? " pf-split-pane-me" : "") +
                (pane.isFocused ? " pf-split-pane-focused" : "")
              }
            />
          );
        })}
      </svg>
    </span>
  );
}
