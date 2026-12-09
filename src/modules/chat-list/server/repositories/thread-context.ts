import type { BbPluginApi } from "@get-bb/plugin-sdk";

export type ThreadContextSdk = Partial<Pick<BbPluginApi["sdk"]["threads"], "context">>;

export function makeThreadContextReader(threads: ThreadContextSdk) {
  return async (threadId: string) => {
    // Older supported BB versions don't expose this SDK method.
    if (typeof threads.context !== "function") return null;
    return (await threads.context({ threadId })).usage;
  };
}
