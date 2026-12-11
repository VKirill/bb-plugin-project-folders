import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { expect, it, vi } from "vitest";
import { makeThreadContextUsageHandlers, threadContextUsageRpc } from ".";

function register(threads: Parameters<typeof makeThreadContextUsageHandlers>[0]) {
  const host = createFakePluginHost({ pluginId: "project-folders" });
  host.bb.rpc.register(
    threadContextUsageRpc,
    makeThreadContextUsageHandlers(threads),
  );
  return (keys: string[]) =>
    host.harness.behavior.callRpc("thread_context_usage_many", { keys });
}

it("returns null usage when neither headState nor context is available", async () => {
  await expect(register({})(["t1"])).resolves.toEqual({ t1: null });
});

it("prefers experimental_headState and batches multiple keys", async () => {
  const usage = { usedTokens: 420, modelContextWindow: 1000, estimated: false };
  const experimental_headState = vi.fn(async ({ threadId }: { threadId: string }) => ({
    contextWindowUsage: threadId === "t1" ? usage : null,
  })) as unknown as NonNullable<
    Parameters<typeof makeThreadContextUsageHandlers>[0]["experimental_headState"]
  >;
  const context = vi.fn();
  const read = register({ experimental_headState, context });
  await expect(read(["t1", "t2", "t1"])).resolves.toEqual({
    t1: usage,
    t2: null,
  });
  expect(experimental_headState).toHaveBeenCalledTimes(2);
  expect(context).not.toHaveBeenCalled();
});

it("falls back to threads.context when experimental_headState is unavailable", async () => {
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
  await expect(read(["t1"])).resolves.toEqual({ t1: usage });
  expect(context).toHaveBeenCalledWith({ threadId: "t1" });
  await expect(
    register({ context: async () => ({ usage: null }) })(["t2"]),
  ).resolves.toEqual({ t2: null });
});
