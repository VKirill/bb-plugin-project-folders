// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, waitFor } from "@testing-library/react";
import { renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type {
  PluginAppBuilder,
  PluginComposerApi,
  PluginThreadActionRegistration,
} from "@get-bb/plugin-sdk/app";
import { registerSidebarThreadActions } from "./register-thread-actions";
import {
  THREAD_FLAG_ICON,
  THREAD_FLAG_WRITE_LIMIT,
} from "../../chat-list";
import {
  clearSidebarNotice,
  useSidebarNotice,
  type SidebarNoticeEntry,
} from "./notice-store";

function makeComposer(
  key: string,
  scope: PluginComposerApi["scope"],
): PluginComposerApi {
  return {
    key,
    scope,
    insert: vi.fn(),
    focus: vi.fn(),
  } as unknown as PluginComposerApi;
}

describe("insert-thread-ref composer targeting", () => {
  afterEach(() => {
    cleanup();
    clearSidebarNotice();
  });

  function setupInsertAction() {
    let insertReg: PluginThreadActionRegistration<unknown> | null = null;
    const app = {
      slots: {
        experimental_threadAction(reg: PluginThreadActionRegistration<unknown>) {
          if (reg.id === "insert-thread-ref") insertReg = reg;
        },
      },
    } as unknown as PluginAppBuilder;

    registerSidebarThreadActions(app);
    expect(insertReg).not.toBeNull();

    let capturedData: unknown;
    let notice: SidebarNoticeEntry | null = null;
    function Harness() {
      capturedData = insertReg!.useData?.({
        threadIds: ["thr_src"],
        experimental_threads: [{ id: "thr_src", projectId: "proj_1" } as never],
      });
      notice = useSidebarNotice();
      return null;
    }

    renderSlot(
      { component: Harness },
      {
        activeThreadId: "thr_other",
        activeProjectId: "proj_1",
        isCompactViewport: false,
        onNavigate: () => {},
        experimental_scrollElement: document.createElement("div"),
      },
      {
        sidebarThreads: {
          threads: [
            {
              id: "thr_src",
              projectId: "proj_1",
              title: "Source chat",
              titleFallback: "Source chat",
            } as never,
          ],
        },
      },
    );

    return {
      reg: insertReg!,
      getData: () => capturedData,
      getNotice: () => notice,
    };
  }

  it("inserts into the focused new-thread composer passed by BB even when a thread is open", () => {
    const newThreadComposer = makeComposer("new-thread:1", {
      kind: "new-thread",
      projectId: "proj_1",
    });
    const { reg, getData } = setupInsertAction();

    const action = reg.item({
      thread: { id: "thr_src", projectId: "proj_1" },
      composer: newThreadComposer,
      data: getData(),
    } as never);
    expect(action).not.toBeNull();
    act(() => {
      action!.run({} as never);
    });

    expect(newThreadComposer.insert).toHaveBeenCalledTimes(1);
    expect(newThreadComposer.focus).toHaveBeenCalledTimes(1);
  });

  it("shows a notice and does not mutate any composer when neither context nor active composer is available", () => {
    const { reg, getData, getNotice } = setupInsertAction();
    const data = {
      ...(getData() as Record<string, unknown>),
      activeComposer: null,
    };

    const action = reg.item({
      thread: { id: "thr_src", projectId: "proj_1" },
      composer: null,
      data,
    } as never);
    expect(action).not.toBeNull();
    act(() => {
      action!.run({} as never);
    });

    expect(getNotice()?.text).toBeTruthy();
  });

  it("uses live activeComposer from useData when BB passes stale context composer: null", () => {
    const liveComposer = makeComposer("thread:thr_other", {
      kind: "thread",
      threadId: "thr_other",
      projectId: "proj_1",
      environmentId: null,
    });
    const { reg, getData } = setupInsertAction();
    const data = { ...(getData() as Record<string, unknown>), activeComposer: liveComposer };

    const action = reg.item({
      thread: { id: "thr_src", projectId: "proj_1" },
      composer: null,
      data,
    } as never);
    expect(action).not.toBeNull();
    act(() => {
      action!.run({} as never);
    });

    expect(liveComposer.insert).toHaveBeenCalledTimes(1);
    expect(liveComposer.focus).toHaveBeenCalledTimes(1);
  });
});

describe("flag-thread action", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.lang = "";
  });

  function setupFlagAction() {
    let flagReg: PluginThreadActionRegistration<unknown> | null = null;
    const app = {
      slots: {
        experimental_threadAction(reg: PluginThreadActionRegistration<unknown>) {
          if (reg.id === "flag-thread") flagReg = reg;
        },
      },
    } as unknown as PluginAppBuilder;
    registerSidebarThreadActions(app);
    expect(flagReg).not.toBeNull();
    return flagReg!;
  }

  function singleItem(
    reg: PluginThreadActionRegistration<unknown>,
    data: {
      flags: Record<string, number>;
      ready: boolean;
      rpc: unknown;
      lang: string;
    },
    threadId = "t1",
  ) {
    return reg.item({
      thread: { id: threadId, projectId: "p1" },
      data,
    } as never);
  }

  function bulkItem(
    reg: PluginThreadActionRegistration<unknown>,
    data: {
      flags: Record<string, number>;
      ready: boolean;
      rpc: unknown;
      lang: string;
    },
    threadIds: string[],
  ) {
    return reg.experimental_bulkItem!({
      threads: threadIds.map((id) => ({ id, projectId: "p1" })),
      data,
    } as never);
  }

  it("loads flag state through useData for menu labels", async () => {
    let flagReg: PluginThreadActionRegistration<unknown> | null = null;
    const app = {
      slots: {
        experimental_threadAction(reg: PluginThreadActionRegistration<unknown>) {
          if (reg.id === "flag-thread") flagReg = reg;
        },
      },
    } as unknown as PluginAppBuilder;
    registerSidebarThreadActions(app);
    expect(flagReg).not.toBeNull();

    let data: unknown;
    function Harness() {
      data = flagReg!.useData!({
        threadIds: ["t1"],
        experimental_threads: [],
      } as never);
      return null;
    }
    renderSlot(
      { component: Harness },
      {
        activeThreadId: null,
        activeProjectId: "p1",
        isCompactViewport: false,
        onNavigate: () => {},
        experimental_scrollElement: document.createElement("div"),
      },
      {
        sidebarThreads: { threads: [], projects: [] },
        rpc: { thread_flags_get: () => ({ t1: 123 }) },
      },
    );

    await waitFor(() =>
      expect(
        (data as { flags?: Record<string, number> } | undefined)?.flags,
      ).toEqual({ t1: 123 }),
    );
    expect((data as { ready?: boolean }).ready).toBe(true);
  });

  it("keeps flag actions unavailable while the first flag read is loading", async () => {
    localStorage.setItem("project-folders:language", "ru");
    document.documentElement.lang = "ru";
    const reg = setupFlagAction();
    let resolveFlags!: (flags: Record<string, number>) => void;
    const rpc = vi.fn(
      () =>
        new Promise<Record<string, number>>((resolve) => {
          resolveFlags = resolve;
        }),
    );
    let data: unknown;
    function Harness() {
      data = reg.useData!({
        threadIds: ["t1"],
        experimental_threads: [],
      } as never);
      return null;
    }
    renderSlot(
      { component: Harness },
      {
        activeThreadId: null,
        activeProjectId: "p1",
        isCompactViewport: false,
        onNavigate: () => {},
        experimental_scrollElement: document.createElement("div"),
      },
      {
        sidebarThreads: { threads: [], projects: [] },
        rpc: { thread_flags_get: rpc },
      },
    );

    expect(data).toMatchObject({ ready: false, flags: {} });
    expect(singleItem(reg, data as never)).toBeNull();
    expect(bulkItem(reg, data as never, ["t1"])).toBeNull();

    await act(async () => {
      resolveFlags({ t1: 123 });
    });
    await waitFor(() =>
      expect((data as { ready?: boolean }).ready).toBe(true),
    );
    expect(singleItem(reg, data as never)?.label).toBe("Снять флажок");
  });

  it("keeps flag actions unavailable when the first flag read fails", async () => {
    localStorage.setItem("project-folders:language", "ru");
    document.documentElement.lang = "ru";
    const reg = setupFlagAction();
    const rpc = vi.fn(async () => {
      throw new Error("read failed");
    });
    let data: unknown;
    function Harness() {
      data = reg.useData!({
        threadIds: ["t1"],
        experimental_threads: [],
      } as never);
      return null;
    }
    renderSlot(
      { component: Harness },
      {
        activeThreadId: null,
        activeProjectId: "p1",
        isCompactViewport: false,
        onNavigate: () => {},
        experimental_scrollElement: document.createElement("div"),
      },
      {
        sidebarThreads: { threads: [], projects: [] },
        rpc: { thread_flags_get: rpc },
      },
    );

    await waitFor(() => expect(rpc).toHaveBeenCalled());
    // Let the first-load retries finish; a failed read still leaves state unknown.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(data).toMatchObject({ ready: false, flags: {} });
    expect(singleItem(reg, data as never)).toBeNull();
    expect(bulkItem(reg, data as never, ["t1"])).toBeNull();
  });

  it("registers the flag icon and toggles a single chat", async () => {
    localStorage.setItem("project-folders:language", "ru");
    document.documentElement.lang = "ru";
    const rpc = {
      call: vi.fn(async () => ({ ok: true as const })),
    };
    const reg = setupFlagAction();
    expect(reg.title).toBe("Поставить флажок");
    expect(reg.icon).toBe(THREAD_FLAG_ICON);
    expect(reg.group).toBe("1_state");

    const flag = singleItem(reg, { flags: {}, ready: true, rpc, lang: "ru" });
    expect(flag?.label).toBe("Поставить флажок");
    expect(flag?.icon).toBe(THREAD_FLAG_ICON);
    await flag!.run({} as never);
    expect(rpc.call).toHaveBeenNthCalledWith(1, "thread_flag_set", {
      threadIds: ["t1"],
      flagged: true,
    });

    const unflag = singleItem(reg, { flags: { t1: 100 }, ready: true, rpc, lang: "ru" });
    expect(unflag?.label).toBe("Снять флажок");
    await unflag!.run({} as never);
    expect(rpc.call).toHaveBeenNthCalledWith(2, "thread_flag_set", {
      threadIds: ["t1"],
      flagged: false,
    });
  });

  it("flags only unflagged chats in a mixed selection and unflags when all are flagged", async () => {
    localStorage.setItem("project-folders:language", "ru");
    document.documentElement.lang = "ru";
    const rpc = {
      call: vi.fn(async () => ({ ok: true as const })),
    };
    const reg = setupFlagAction();

    const flag = bulkItem(
      reg,
      { flags: { t1: 100 }, ready: true, rpc, lang: "ru" },
      ["t1", "t2"],
    );
    expect(flag?.label).toBe("Поставить флажок");
    await flag!.run({} as never);
    expect(rpc.call).toHaveBeenNthCalledWith(1, "thread_flag_set", {
      threadIds: ["t2"],
      flagged: true,
    });

    const unflag = bulkItem(
      reg,
      { flags: { t1: 100, t2: 200 }, ready: true, rpc, lang: "ru" },
      ["t1", "t2"],
    );
    expect(unflag?.label).toBe("Снять флажок");
    await unflag!.run({} as never);
    expect(rpc.call).toHaveBeenNthCalledWith(2, "thread_flag_set", {
      threadIds: ["t1", "t2"],
      flagged: false,
    });
  });

  it("splits large bulk selections into requests within the write limit", async () => {
    localStorage.setItem("project-folders:language", "ru");
    document.documentElement.lang = "ru";
    const rpc = {
      call: vi.fn(async () => ({ ok: true as const })),
    };
    const reg = setupFlagAction();
    const ids = Array.from(
      { length: THREAD_FLAG_WRITE_LIMIT + 1 },
      (_, index) => `t${index}`,
    );

    const flag = bulkItem(
      reg,
      { flags: {}, ready: true, rpc, lang: "ru" },
      ids,
    );
    expect(flag?.label).toBe("Поставить флажок");
    await flag!.run({} as never);

    expect(rpc.call).toHaveBeenCalledTimes(2);
    expect(rpc.call).toHaveBeenNthCalledWith(1, "thread_flag_set", {
      threadIds: ids.slice(0, THREAD_FLAG_WRITE_LIMIT),
      flagged: true,
    });
    expect(rpc.call).toHaveBeenNthCalledWith(2, "thread_flag_set", {
      threadIds: ids.slice(THREAD_FLAG_WRITE_LIMIT),
      flagged: true,
    });
  });
});
