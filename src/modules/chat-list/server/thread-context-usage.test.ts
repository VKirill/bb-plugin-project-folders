import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { expect, it, vi } from "vitest";
import { makeThreadContextUsageHandlers, threadContextUsageRpc } from ".";

function register(threads: Parameters<typeof makeThreadContextUsageHandlers>[0]) {
  const host = createFakePluginHost({ pluginId: "project-folders" });
  host.bb.rpc.register(threadContextUsageRpc, makeThreadContextUsageHandlers(threads));
  return (threadId: string) =>
    host.harness.behavior.callRpc("thread_context_usage", { threadId });
}

it("returns no usage on supported BB versions without the context API", async () => {
  await expect(register({})("t1")).resolves.toEqual({ usage: null });
});

it("returns only usage counters and tolerates missing usage", async () => {
  const usage = { usedTokens: 350, modelContextWindow: 1000, estimated: true };
  const context = vi.fn(async () => ({
    usage: {
      ...usage,
      snapshot: {
        ...usage,
        capturedAt: "2026-12-09T12:00:00Z",
        model: "example",
        contextWindowTokens: usage.modelContextWindow,
        providerSessionId: "session",
        providerTurnId: null,
        autoCompactAtTokens: null,
        categories: [],
      },
    },
  }));
  const read = register({ context });
  await expect(read("t1")).resolves.toEqual({ usage });
  expect(context).toHaveBeenCalledWith({ threadId: "t1" });
  await expect(register({ context: async () => ({ usage: null }) })("t2"))
    .resolves.toEqual({ usage: null });
});
