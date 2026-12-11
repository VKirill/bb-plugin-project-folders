import type { ExperimentalMachineIconInput } from "@get-bb/plugin-sdk/app";
import type { Fill } from "../../../../preferences";

export type MachineLook = { icon: string; color?: string; fill: Fill };

export type MachineIconSource = "user" | "thread-host" | "sdk-hosts" | "fallback";

export function isDefaultMachineIcon(icon: string | undefined): boolean {
  return !icon || icon === "icon:Zap";
}

export function resolveMachineAutoIcon(args: {
  userIcon?: string;
  levelIcon?: string;
  threadHostIcon?: string;
  sdkHost?: Partial<ExperimentalMachineIconInput> | null;
  computeIconName?: (machine: ExperimentalMachineIconInput) => string;
}): { icon: string; source: MachineIconSource } {
  const { userIcon, levelIcon, threadHostIcon, sdkHost, computeIconName } = args;

  if (userIcon && !isDefaultMachineIcon(userIcon)) {
    return { icon: userIcon, source: "user" };
  }
  if (levelIcon && !isDefaultMachineIcon(levelIcon)) {
    return { icon: levelIcon, source: "user" };
  }
  if (threadHostIcon) {
    return { icon: threadHostIcon, source: "thread-host" };
  }
  if (
    sdkHost &&
    (sdkHost.kind !== undefined || sdkHost.os !== undefined) &&
    computeIconName
  ) {
    const computed = computeIconName({
      kind: sdkHost.kind ?? null,
      os: sdkHost.os ?? null,
    });
    if (computed) {
      return { icon: computed, source: "sdk-hosts" };
    }
  }
  return { icon: "icon:Zap", source: "fallback" };
}

export function machineGlyphClass(connected: boolean, icon: string) {
  return !connected
    ? "pf-bolt-offline"
    : icon === "icon:Zap"
      ? "pf-bolt-live"
      : undefined;
}
