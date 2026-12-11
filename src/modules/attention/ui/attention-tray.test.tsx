// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { setAttentionSummary } from "../models/attention";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  app = await loadPluginApp(() => import("../../../../app"));
});
afterEach(() => {
  cleanup();
  setAttentionSummary({ count: 0, tone: "neutral" });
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

describe("attention sidebar-footer disclosure tray", () => {
  it("registers as a sidebar footer disclosure with custom Bell icon and counter overlay (no left-rail navPanel)", () => {
    expect(app.navPanels.map((p) => p.id)).toEqual(["folders"]);
    const footer = app.experimentalSidebarFooterItems.find(
      (item) => item.id === "attention",
    );
    expect(footer).toBeTruthy();
    expect(footer?.kind).toBe("disclosure");
    expect(footer?.icon).toBe("project-folders/Bell");
    expect(app.icons.some((i) => i.name === "project-folders/Bell")).toBe(true);
    expect(app.appOverlays.some((o) => o.id === "attention-counter")).toBe(true);
  });

  it("renders attention rows with Project / Section, dismisses on click, and marks all read", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const footer = app.experimentalSidebarFooterItems.find(
      (item) => item.id === "attention",
    )!;
    if (footer.kind !== "disclosure") throw new Error("expected disclosure");
    const dismiss = vi.fn();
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
      footer,
      { dismiss },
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
    expect(dismiss).toHaveBeenCalledTimes(1);

    const readAllBtn = view.getByRole("button", { name: "Прочитать всё" });
    fireEvent.click(readAllBtn);
    await waitFor(() => expect(markRead).toHaveBeenCalledTimes(3));
    expect(markRead).toHaveBeenCalledWith({ threadId: "t-ask" });
    expect(markRead).toHaveBeenCalledWith({ threadId: "t-done" });
    expect(markRead).toHaveBeenCalledWith({ threadId: "t-sub" });
    view.lifecycle.unmount();
  });

  it("updates bell icon badge via AttentionCounter overlay and shows empty state when quiet", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const overlay = app.appOverlays.find((o) => o.id === "attention-counter")!;
    const bellIcon = app.icons.find((i) => i.name === "project-folders/Bell")!;
    const IconComp = bellIcon.component;

    const iconView = render(<IconComp />);
    expect(iconView.container.querySelector(".pf-attn-bell-badge")).toBeNull();

    const counterView = renderSlot(
      overlay,
      {},
      {
        sidebarThreads: {
          threads: [
            makeThread("t-err", { indicator: "unread-error", isUnread: true }),
            makeThread("t-done", { isUnread: true }),
          ],
          projects: [],
        },
      },
    );
    await waitFor(() => {
      const badge = iconView.container.querySelector(".pf-attn-bell-badge");
      expect(badge?.textContent).toBe("2");
      expect(badge?.getAttribute("data-tone")).toBe("critical");
    });
    counterView.lifecycle.unmount();
    iconView.unmount();

    const footer = app.experimentalSidebarFooterItems.find(
      (item) => item.id === "attention",
    )!;
    if (footer.kind !== "disclosure") throw new Error("expected disclosure");
    const emptyView = renderSlot(
      footer,
      { dismiss: vi.fn() },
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
      await emptyView.findByText("Сейчас ничего не требует внимания."),
    ).toBeTruthy();
    expect(emptyView.queryByRole("button", { name: "Прочитать всё" })).toBeNull();
    emptyView.lifecycle.unmount();
  });
});
