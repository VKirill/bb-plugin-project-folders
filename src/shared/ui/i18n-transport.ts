import { experimental_usePluginId, useRpc } from "@get-bb/plugin-sdk/app";
import { hasRuntimeMember } from "./runtime";

export type I18nBundleKind = "ui" | "errors";

export type I18nBundleFetcher = (input: {
  lang: string;
  kind: I18nBundleKind;
}) => Promise<{ entries: Record<string, string> }>;

const DEFAULT_PLUGIN_ID = "project-folders";

let explicitFetcher: I18nBundleFetcher | null = null;
let rpcCallRef: ((method: string, input: unknown) => Promise<unknown>) | null =
  null;
let currentPluginId = DEFAULT_PLUGIN_ID;
const readyListeners = new Set<() => void>();

function notifyReady(): void {
  for (const listener of [...readyListeners]) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors during transport bind.
    }
  }
}

export function getPluginStoragePrefix(): string {
  return currentPluginId || DEFAULT_PLUGIN_ID;
}

export function usePluginStoragePrefix(): string {
  if (hasRuntimeMember("experimental_usePluginId")) {
    try {
      const id = experimental_usePluginId();
      if (typeof id === "string" && id.length > 0) {
        currentPluginId = id;
        return id;
      }
    } catch {
      // Outside a BB plugin runtime (e.g., isolated unit tests).
    }
  }
  return currentPluginId || DEFAULT_PLUGIN_ID;
}

export function hasI18nFetcher(): boolean {
  return explicitFetcher !== null || rpcCallRef !== null;
}

export function registerI18nFetcher(fetcher: I18nBundleFetcher | null): void {
  const had = hasI18nFetcher();
  explicitFetcher = fetcher;
  if (fetcher === null) rpcCallRef = null;
  if (!had && hasI18nFetcher()) notifyReady();
}

export function onI18nFetcherReady(listener: () => void): () => void {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

export function fetchI18nBundle(
  lang: string,
  kind: I18nBundleKind,
): Promise<Record<string, string> | null> {
  const active =
    explicitFetcher ??
    (rpcCallRef
      ? async (input: { lang: string; kind: I18nBundleKind }) => {
          const res = (await rpcCallRef!("i18n_bundle", input)) as {
            entries?: Record<string, string>;
          } | null;
          return { entries: res?.entries ?? {} };
        }
      : null);
  if (!active) return Promise.resolve(null);
  return active({ lang, kind })
    .then((res) =>
      res && typeof res.entries === "object" && res.entries !== null
        ? res.entries
        : null,
    )
    .catch(() => null);
}

/**
 * Safely binds BB's active RPC client and pluginId for single-language on-demand
 * locale/error loading without breaking isolated unit tests outside PluginRuntime.
 */
export function useBindI18nTransport(): void {
  usePluginStoragePrefix();
  if (!hasRuntimeMember("useRpc")) return;
  try {
    const rpc = useRpc() as {
      call?: (method: string, input: unknown) => Promise<unknown>;
    };
    if (typeof rpc?.call === "function" && rpcCallRef !== rpc.call) {
      const had = hasI18nFetcher();
      rpcCallRef = rpc.call;
      if (!had) notifyReady();
    }
  } catch {
    // Ignore outside React PluginRuntime contexts in unit tests.
  }
}
