// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  app = await loadPluginApp(() => import("../../../../app"));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.lang = "";
});

const makeThread = (
  id: string,
  over: Partial<PluginSidebarThread> = {},
): PluginSidebarThread =>
  ({
    id,
    projectId: "p1",
    title: `Chat ${id}`,
    titleFallback: null,
    displayTitle: `Chat ${id}`,
    parentThreadId: null,
    lifecycleOwnerThreadId: null,
    parentNotifications: "auto",
    sourceThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "codex",
    status: "idle",
    runtimeStatus: "idle",
    queuedWork: "none",
    hasPendingInteraction: false,
    activity: {
      workflows: 0,
      backgroundAgents: 0,
      backgroundCommands: 0,
      planMode: 0,
      goals: 0,
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    pinnedAt: null,
    pinSortKey: null,
    isArchived: false,
    archivedAt: null,
    href: `/projects/p1/threads/${id}`,
    isHidden: false,
    environment: {
      id: "e1",
      name: null,
      branchName: null,
      path: "/work/sec",
      isWorktree: false,
      providerId: null,
      workspaceDisplayKind: null,
    },
    experimental_workEnvironmentIds: [],
    host: { id: "h1", name: "Mini", experimental_icon: "Laptop" },
    createdAt: Date.now() - 60_000,
    updatedAt: Date.now() - 60_000,
    lastReadAt: null,
    latestAttentionAt: Date.now() - 60_000,
    experimental_statusChangedAt: Date.now() - 60_000,
    ...over,
  }) as PluginSidebarThread;

describe("attention navPanel", () => {
  it("registers as second navPanel with BellDot icon and experimental_useBadge", () => {
    expect(app.navPanels[0]?.id).toBe("folders");
    const panel = app.navPanels.find((p) => p.id === "attention");
    expect(panel).toBeTruthy();
    expect(panel?.icon).toBe("BellDot");
    expect(typeof panel?.experimental_useBadge).toBe("function");
  });

  it("renders attention threads with Project / Section, navigates on click, and marks all read", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const panel = app.navPanels.find((p) => p.id === "attention")!;
    const markRead = vi.fn(async () => ({}) as never);
    const threads = [
      makeThread("t-ask", {
        title: "Вопрос по релизу",
        displayTitle: "Вопрос по релизу",
        hasPendingInteraction: true,
        isUnread: true,
      }),
      makeThread("t-done", {
        title: "Сборка готова",
        displayTitle: "Сборка готова",
        isUnread: true,
      }),
      makeThread("t-sub", {
        parentThreadId: "t-done",
        isUnread: true,
      }),
    ];
    const view = renderSlot(
      panel,
      { subPath: "" },
      {
        sidebarThreads: {
          threads,
          projects: [
            {
              id: "p1",
              name: "BB-сервис",
              isPersonal: false,
              href: "/projects/p1",
              settingsHref: "/projects/p1/settings",
            } as never,
          ],
        },
        sdk: { threads: { markRead } },
        rpc: {
          list: () => ({
            roots: [
              {
                id: "p1",
                projectId: "p1",
                hostId: "h1",
                parentId: null,
                path: "/work",
                name: "BB-сервис",
              },
            ],
            folders: [
              {
                id: "s1",
                projectId: "p1",
                hostId: "h1",
                parentId: null,
                path: "/work/sec",
                name: "project-folders",
              },
            ],
            bindings: { e1: "s1" },
            places: {},
            errors: [],
            machines: [{ id: "h1", name: "Mini", connected: true }],
          }),
        },
      },
    );

    const askLink = await view.findByRole("link", {
      name: /Вопрос по релизу/,
    });
    await waitFor(() =>
      expect(askLink.textContent).toContain("BB-сервис / project-folders"),
    );
    expect(view.queryByText("Chat t-sub")).toBeNull();

    fireEvent.click(askLink);
    expect(
      view.inspection.navigateCalls.some(
        (call) => call.method === "toThread" && call.threadId === "t-ask",
      ),
    ).toBe(true);

    const readAllBtn = view.getByRole("button", { name: "Прочитать всё" });
    fireEvent.click(readAllBtn);
    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(3));
    expect(markRead).toHaveBeenCalledWith({ threadId: "t-ask" });
    expect(markRead).toHaveBeenCalledWith({ threadId: "t-done" });
    expect(markRead).toHaveBeenCalledWith({ threadId: "t-sub" });
    view.lifecycle.unmount();
  });

  it("shows empty state and disables Mark all read when nothing needs attention", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const panel = app.navPanels.find((p) => p.id === "attention")!;
    const view = renderSlot(
      panel,
      { subPath: "" },
      {
        sidebarThreads: { threads: [makeThread("quiet")], projects: [] },
        rpc: {
          list: () => ({
            roots: [],
            folders: [],
            bindings: {},
            places: {},
            errors: [],
            machines: [],
          }),
        },
      },
    );
    expect(
      await view.findByText("Сейчас ничего не требует внимания."),
    ).toBeTruthy();
    const readAllBtn = view.getByRole("button", {
      name: "Прочитать всё",
    }) as HTMLButtonElement;
    expect(readAllBtn.disabled).toBe(true);
    view.lifecycle.unmount();
  });
});
