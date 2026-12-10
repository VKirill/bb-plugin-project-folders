import type { Fill } from "../../../../preferences";

export type MachineLook = { icon: string; color?: string; fill: Fill };

export function machineGlyphClass(connected: boolean, icon: string) {
  return !connected
    ? "pf-bolt-offline"
    : icon === "icon:Zap"
      ? "pf-bolt-live"
      : undefined;
}
