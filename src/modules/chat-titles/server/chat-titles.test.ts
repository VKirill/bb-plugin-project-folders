import {
  createFakePluginHost,
  makeThreadResponse,
} from "@get-bb/plugin-sdk/testing";
import { afterEach, expect, it, vi } from "vitest";
import plugin from "../../../../server";

type Host = ReturnType<typeof createFakePluginHost>;
type State = {
  undo: Record<string, string>;
  failures: { threadId: string; error: string; attempts: number }[];
};
const pin = { providerId: "codex", model: "small" };
let host: Host;

async function setup(model: typeof pin | null = null) {
  const chat = {
    title: null as string | null,
    status: "idle",
    helperStatus: "idle",
    output: "Named by model" as string | null,
    createdAt: Date.now(),
  };
  const thread = (extra = {}) =>
    makeThreadResponse({
      id: "t1", projectId: "p1", title: chat.title, createdAt: chat.createdAt,
      environmentId: null, ...extra,
    });
  const helper = () =>
    makeThreadResponse({
      id: "h1", projectId: "p1", title: "Chat title helper", visibility: "hidden",
      originPluginId: "project-folders", environmentId: null,
      status: chat.helperStatus as "idle",
    });
  const sdk = {
    regenerate: vi.fn(async () => {
      chat.title = "Named by BB";
      return thread();
    }),
    models: vi.fn(async () => ({ models: [{ id: "small", model: "small" }], selectedOnlyModels: [] as {id:string;model:string}[] })),
    spawn: vi.fn(async () => helper()),
    remove: vi.fn(async () => ({}) as never),
    update: vi.fn(async (a: { title?: string | null }) => {
      chat.title = a.title ?? null;
      return thread();
    }),
    beforeOutput: () => {},
  };
  host = createFakePluginHost({
    pluginId: "project-folders",
    agentSkillIds: ["project-folders"],
    sdk: {
      projects: {
        list: async (args?: { includePersonal?: boolean }) =>
          (args?.includePersonal ? [{ id: "personal", kind: "personal", sources: [] }] : []) as never,
      },
      hosts: { list: async () => [] },
      environments: { list: async () => [] },
      providers: {
        models: sdk.models as never,
      },
      threads: {
        list: async () => [],
        get: async ({ threadId }: { threadId: string }) =>
          (threadId === "h1" ? helper() : thread()) as never,
        conversationOutline: async () =>
          ({ items: [{ role: "user", preview: "Fix login" }], maxSeq: 1 }) as never,
        output: async () => {
          await sdk.beforeOutput();
          return { output: chat.output } as never;
        },
        stop: async () => ({}) as never,
        delete: sdk.remove,
        spawn: sdk.spawn as never,
        update: sdk.update as never,
        experimental_regenerateTitle: sdk.regenerate as never,
      },
    },
  });
  await plugin(host.bb);
  const { callRpc, emitThreadEvent } = host.harness.behavior;
  const call = (name: string, input: unknown = null) => callRpc(name, input as never);
  await call("chat_titles_save", { enabled: true, model });
  return {
    chat, sdk, call, helper,
    state: () => call("chat_titles_get", { threadIds: ["t1"] }) as Promise<State>,
    create: () => emitThreadEvent("thread.created", { thread: thread() }),
    seen: () =>
      emitThreadEvent("experimental_thread.events", { thread: thread(), sequence: 1 }),
    async reply() {
      await emitThreadEvent("thread.idle", { thread: thread(), lastAssistantText: "Done" });
      await new Promise((r) => setTimeout(r, 30));
    },
    emit: emitThreadEvent,
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await host.harness.lifecycle.dispose();
});

it("manually names a chat with a saved model and takes the name back", async () => {
  const s = await setup(pin);
  await s.create();
  s.chat.title = "First by BB";
  await s.seen();
  await s.call("chat_title_generate", {threadId:"t1"});
  await s.reply();
  expect(s.sdk.spawn).toHaveBeenCalledTimes(1);
  expect((await s.state()).undo).toEqual({ t1: "Named by model" });
  await s.call("chat_title_restore", { threadId: "t1" });
  expect(s.chat.title).toBe("First by BB");
  expect((await s.state()).undo).toEqual({});
  await s.reply();
  expect(s.sdk.spawn).toHaveBeenCalledTimes(1);
});

it("leaves alone a name typed before the first reply", async () => {
  const s = await setup(pin);
  await s.create();
  s.chat.title = "First by BB";
  await s.seen();
  s.chat.title = "Mine";
  await s.reply();
  expect(s.sdk.spawn).not.toHaveBeenCalled();
  expect(s.sdk.regenerate).not.toHaveBeenCalled();
});

it("leaves alone a name typed in the sidebar before BB named the chat", async () => {
  const s = await setup(pin);
  await s.create();
  s.chat.title = "Mine";
  await s.call("chat_title_typed", { threadId: "t1", title: "Mine" });
  await s.reply();
  expect(s.sdk.spawn).not.toHaveBeenCalled();
  expect(s.sdk.regenerate).not.toHaveBeenCalled();
});

it("ignores chats created before naming was turned on, and unanswered ones", async () => {
  const s = await setup(pin);
  await s.reply();
  await s.create();
  await s.emit("thread.idle", {
    thread: makeThreadResponse({ id: "t1" }), lastAssistantText: null,
  });
  expect(s.sdk.spawn).not.toHaveBeenCalled();
  expect(s.sdk.regenerate).not.toHaveBeenCalled();
});

it("stops after three failures, keeps the reason and starts over with another model", async () => {
  const s = await setup(pin);
  const warn = vi.spyOn(host.bb.log, "warn");
  s.sdk.spawn.mockRejectedValue(new Error("daily limit reached"));
  await s.create();
  const start = Date.now();
  const now = vi.spyOn(Date, "now");
  await s.reply();
  await s.reply();
  expect(s.sdk.spawn).toHaveBeenCalledTimes(1);
  for (const minutes of [6, 40, 500, 900]) {
    now.mockReturnValue(start + minutes * 60_000);
    await s.reply();
  }
  expect(s.sdk.spawn).toHaveBeenCalledTimes(3);
  const [failure] = (await s.state()).failures;
  expect(failure).toMatchObject({ threadId: "t1", attempts: 3 });
  expect(failure!.error).toContain("could not write");
  expect(JSON.stringify([await s.state(), warn.mock.calls, host.bb.storage.database().prepare("SELECT lastError FROM chat_titles").all()])).not.toContain("daily limit reached");
  await s.call("chat_titles_save", { enabled: true, model: null });
  expect((await s.state()).failures).toEqual([]);
});

it("asks the chosen model through a hidden chat and deletes it", async () => {
  const s = await setup(pin);
  await s.create();
  await s.reply();
  expect(s.sdk.spawn).toHaveBeenCalledWith(
    expect.objectContaining({
      ...pin,
      visibility: "hidden",
      // Never the chat's own project or checkout.
      projectId: "personal",
      environment: { type: "host", workspace: { type: "personal" } },
      permissionMode: "accept-edits",
    }),
  );
  expect(s.sdk.remove).toHaveBeenCalledWith(expect.objectContaining({ threadId: "h1" }));
  expect(s.chat.title).toBe("Named by model");
});

it("does not start a helper for a model the provider does not have", async () => {
  const s = await setup({ providerId: "codex", model: "gone" });
  await expect(s.call("chat_title_generate", { threadId: "t1" })).rejects.toThrow(/no model “gone”/);
  expect(s.sdk.spawn).not.toHaveBeenCalled();
});

it("reports why the helper failed", async () => {
  const s = await setup(pin);
  s.chat.helperStatus = "error";
  const run = s.call("chat_title_generate", { threadId: "t1" });
  const rejected = expect(run).rejects.toThrow(/could not write/);
  await new Promise((r) => setTimeout(r, 30));
  await s.emit("thread.failed", { thread: s.helper(), error: "not signed in" });
  await rejected;
  expect(s.sdk.remove).toHaveBeenCalled();
});

it("stops a helper that asks to use a tool", async () => {
  const s = await setup(pin);
  s.chat.helperStatus = "active";
  const rejected = expect(
    s.call("chat_title_generate", { threadId: "t1" }),
  ).rejects.toThrow(/could not write/);
  await new Promise((r) => setTimeout(r, 30));
  await s.emit("interaction.pending", { thread: s.helper(), interaction: {} as never });
  await rejected;
  expect(s.sdk.remove).toHaveBeenCalled();
});

it("keeps a name typed while the model was thinking", async () => {
  const s = await setup(pin);
  await s.create();
  s.sdk.beforeOutput = () => { s.chat.title = "Mine"; };
  await s.reply();
  expect(s.chat.title).toBe("Mine");
  expect(s.sdk.update).not.toHaveBeenCalled();
});

it("refuses to undo a name changed since, and keeps no history of the helper", async () => {
  const s = await setup(pin);
  await s.call("chat_title_generate", { threadId: "t1" });
  s.chat.title = "Mine";
  await expect(s.call("chat_title_restore", { threadId: "t1" })).rejects.toThrow(/changed since/);
  await s.emit("thread.created", { thread: s.helper() });
  await s.emit("thread.deleted", { thread: s.helper() });
  const rows = host.bb.storage.database()
    .prepare("SELECT threadId FROM thread_export_snapshots WHERE threadId='h1' UNION ALL SELECT threadId FROM pending_exports WHERE threadId='h1'")
    .all();
  expect(rows).toEqual([]);
});

it("preserves a first header edit without any earlier BB title", async () => {
  const s = await setup(pin);
  await s.create();
  s.chat.title = "My header";
  await s.reply();
  expect(s.sdk.spawn).not.toHaveBeenCalled();
  expect(s.chat.title).toBe("My header");
});

it("skips unconditional native generation without a saved model, even for a stale menu", async () => {
  const s = await setup();
  s.chat.title = "A";
  await s.create();
  await s.reply();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  s.sdk.regenerate.mockImplementation(async () => {
    await gate;
    s.chat.title = "C";
    return makeThreadResponse({ id: "t1", title: "C" });
  });
  const run = s.call("chat_title_generate", { threadId: "t1" });
  // A header rename sends neither a plugin event nor a sidebar RPC.
  s.chat.title = "B";
  release();
  expect(await run).toMatchObject({ changed: false });
  expect(s.sdk.regenerate).not.toHaveBeenCalled();
  expect(s.sdk.spawn).not.toHaveBeenCalled();
  expect(s.sdk.update).not.toHaveBeenCalled();
  expect(s.chat.title).toBe("B");
  expect((await s.state()).undo).toEqual({});
});

it("rereads a silent header edit during manual helper generation", async () => {
  const s = await setup(pin);
  s.chat.title = "A";
  s.chat.output = "C";
  s.sdk.beforeOutput = () => { s.chat.title = "B"; };
  await s.call("chat_title_generate", { threadId: "t1" });
  expect(s.chat.title).toBe("B");
  expect(s.sdk.update).not.toHaveBeenCalled();
  expect((await s.state()).undo).toEqual({});
});

it.each([true, false])("ignores late helper results after configuration change (failure %s)", async (fail) => {
  const s = await setup(pin);
  await s.create();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  s.sdk.beforeOutput = async () => {
    await gate;
    if (fail) throw new Error("internal");
  };
  await s.reply();
  expect(s.sdk.spawn).toHaveBeenCalled();
  await s.call("chat_titles_save", fail ? {enabled:true, model:{...pin, model:"other"}} : {enabled:false, model:pin});
  release();
  await vi.waitFor(() => expect(s.sdk.remove).toHaveBeenCalled());
  expect(s.sdk.update).not.toHaveBeenCalled();
  expect((await s.state()).failures).toEqual([]);
});

it("accepts a selected-only pin from More", async () => {
  const s = await setup({...pin, model:"more"});
  s.sdk.models.mockResolvedValue({models:[{id:"other", model:"other"}], selectedOnlyModels:[{id:"more",model:"more"}]});
  await s.create();
  await s.reply();
  expect(s.sdk.models).toHaveBeenCalledWith(expect.objectContaining({selectedModel:"more"}));
  expect(s.sdk.spawn).toHaveBeenCalled();
});

it("can restore the oldest of 501 unchanged titles", async () => {
  const s = await setup(pin);
  await s.call("chat_title_generate", {threadId:"t1"});
  const insert = host.bb.storage.database().prepare("INSERT INTO chat_titles SELECT ?, observed, manual, done, written, previous, attempts, nextAttemptAt, lastError, failedAt FROM chat_titles WHERE threadId='t1'");
  for(let i=2;i<=501;i++) insert.run("t"+i);
  expect((await s.state()).undo).toEqual({t1:"Named by model"});
  await s.call("chat_title_restore", {threadId:"t1"});
  expect(s.chat.title).toBeNull();
});
