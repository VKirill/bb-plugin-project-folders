import type { CSSProperties } from "react";
import { experimental_Icon as HostIcon } from "@get-bb/plugin-sdk/app";
import { pfDebug } from "../../src/shared/ui/debug-log";
import {
  CORE_ICON_NAMES,
  EXTENDED_ICON_NAMES,
  type CoreIconName,
  type ExtendedIconName,
} from "./icon-registry";

export type BuiltinIconName = CoreIconName | ExtendedIconName;
export type IconName = string;

export const ICON_NAMES: readonly BuiltinIconName[] = [
  ...CORE_ICON_NAMES,
  ...EXTENDED_ICON_NAMES,
];

const ICON_NAME_SET: ReadonlySet<string> = new Set(ICON_NAMES);

/** Legacy icon names mapped to BB's current host icon registry. */
const LEGACY_ICON_ALIASES: Readonly<Record<string, BuiltinIconName>> = {
  FolderLibrary: "Layers",
  Monitor: "Laptop",
  Pencil: "Edit",
  Refresh01: "RotateCcw",
};

export function isBuiltinIconName(name: string): name is BuiltinIconName {
  return ICON_NAME_SET.has(name);
}

export function preloadExtendedIcons(): Promise<void> {
  return Promise.resolve();
}

export interface IconProps {
  name: IconName;
  fallback?: string;
  className?: string;
  style?: CSSProperties;
  "aria-hidden"?: boolean | "true" | "false";
  "aria-label"?: string;
}

function hasBbPluginRuntime(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    Boolean(
      (globalThis as { __bbPluginRuntime?: { pluginSdkApp?: unknown } })
        .__bbPluginRuntime?.pluginSdkApp,
    )
  );
}

export function Icon({
  name,
  fallback = "Folder",
  className,
  style,
  "aria-hidden": ariaHidden,
  "aria-label": ariaLabel,
}: IconProps) {
  const aliased = LEGACY_ICON_ALIASES[name] ?? name;
  const isMachineIcon = aliased.startsWith("machine:");
  // Plugin-scoped names ("plugin-id/Icon") resolve through the host's icon
  // registry, not the built-in icon table, so they are not fallbacks.
  if (
    !isMachineIcon &&
    !aliased.includes("/") &&
    !isBuiltinIconName(aliased)
  ) {
    pfDebug("icons", "fallback", { name });
  }
  if (!hasBbPluginRuntime()) {
    return (
      <span
        className={className}
        style={style}
        aria-hidden={ariaHidden}
        aria-label={ariaLabel}
        data-icon={aliased}
        data-icon-fallback={fallback}
      />
    );
  }
  return (
    <HostIcon
      name={aliased}
      fallback={fallback}
      className={className}
      style={style}
      aria-hidden={ariaHidden}
      aria-label={ariaLabel}
    />
  );
}
