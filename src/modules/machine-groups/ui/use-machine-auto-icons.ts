import { useEffect, useMemo, useRef, useState } from "react";
import {
  useSdk,
  type ExperimentalMachineIconInput,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import type { ItemStyles, Prefs } from "../../../../preferences";
import { machineKey } from "../../../../preferences";
import { pfDebug } from "../../../shared/ui/debug-log";
import { getRuntimeMember, hasRuntimeMember } from "../../../shared/ui/runtime";
import {
  resolveMachineAutoIcon,
  type MachineIconSource,
  type MachineLook,
} from "../models/appearance";

type SdkHostIconInfo = Partial<ExperimentalMachineIconInput>;

export function useMachineAutoIcons(
  threads: readonly PluginSidebarThread[],
) {
  const sdk = hasRuntimeMember("useSdk") ? useSdk() : null;
  const [sdkHostsById, setSdkHostsById] = useState<
    ReadonlyMap<string, SdkHostIconInfo>
  >(() => new Map());
  const loggedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!sdk) return;
    let active = true;
    try {
      const result = sdk.hosts?.list?.();
      if (!result || typeof result.then !== "function") return;
      void result
        .then((hosts) => {
          if (!active || !Array.isArray(hosts)) return;
          const next = new Map<string, SdkHostIconInfo>();
          for (const host of hosts) {
            if (!host || typeof host.id !== "string") continue;
            const kind = (host as { kind?: ExperimentalMachineIconInput["kind"] })
              .kind;
            const os = (host as { os?: ExperimentalMachineIconInput["os"] }).os;
            if (kind !== undefined || os !== undefined) {
              next.set(host.id, { kind: kind ?? null, os: os ?? null });
            }
          }
          if (next.size > 0) setSdkHostsById(next);
        })
        .catch(() => undefined);
    } catch {
      // Unmocked or unavailable sdk.hosts.list: fall back silently.
    }
    return () => {
      active = false;
    };
  }, [sdk]);

  const threadHostIcons = useMemo(() => {
    const map = new Map<string, string>();
    for (const thread of threads) {
      const host = thread.host;
      if (
        host &&
        typeof host.id === "string" &&
        typeof host.experimental_icon === "string" &&
        host.experimental_icon.length > 0 &&
        !map.has(host.id)
      ) {
        map.set(host.id, host.experimental_icon);
      }
    }
    return map;
  }, [threads]);

  const runtimeMachineIconName = getRuntimeMember<
    (machine: ExperimentalMachineIconInput) => string
  >("experimental_machineIconName");
  const computeIconName =
    typeof runtimeMachineIconName === "function"
      ? runtimeMachineIconName
      : undefined;

  return (
    hostId: string,
    baseLook: MachineLook,
    prefs: Prefs,
    items: ItemStyles,
  ): MachineLook => {
    const own = items[machineKey(hostId)];
    const levelIcon = prefs.appearance.levels.machine?.icon;
    const { icon, source } = resolveMachineAutoIcon({
      userIcon: own?.icon,
      levelIcon,
      threadHostIcon: threadHostIcons.get(hostId),
      sdkHost: sdkHostsById.get(hostId) ?? null,
      computeIconName,
    });
    const logKey = `${hostId}:${source}`;
    if (!loggedRef.current.has(logKey)) {
      loggedRef.current.add(logKey);
      pfDebug("machine-icon", "source", {
        hostId,
        source: source as MachineIconSource,
      });
    }
    return { ...baseLook, icon };
  };
}
