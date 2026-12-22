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
