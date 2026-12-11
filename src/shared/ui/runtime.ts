interface BbPluginRuntimeGlobal {
  __bbPluginRuntime?: {
    pluginSdkApp?: Record<string, unknown>;
  };
}

export function hasBbPluginRuntime(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    Boolean(
      (globalThis as BbPluginRuntimeGlobal).__bbPluginRuntime?.pluginSdkApp,
    )
  );
}

export function hasRuntimeMember(name: string): boolean {
  if (typeof globalThis === "undefined") return false;
  const app = (globalThis as BbPluginRuntimeGlobal).__bbPluginRuntime
    ?.pluginSdkApp;
  return Boolean(app && app[name] !== undefined);
}

export function getRuntimeMember<T>(name: string): T | undefined {
  if (typeof globalThis === "undefined") return undefined;
  const app = (globalThis as BbPluginRuntimeGlobal).__bbPluginRuntime
    ?.pluginSdkApp;
  return app ? (app[name] as T | undefined) : undefined;
}
