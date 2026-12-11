// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { folderKey, projectKey, type ItemStyles } from "../../../../preferences";
import { installTestMatchMedia, setCompactViewport } from "../../../../test-match-media";

let app: Awaited<ReturnType<typeof loadPluginApp>>;

beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("../../../../app"));
});

afterEach(() => {
  setCompactViewport(false);
  cleanup();
  localStorage.clear();
  document.documentElement.lang = "";
});

function makeThread(overrides: Partial<PluginSidebarThread> = {}): PluginSidebarThread {
  const now = Date.now();
  const id = overrides.id ?? "t1";
  const projectId = overrides.projectId ?? "p1";
  return {
    id,
    projectId,
    title: "Chat Alpha",
    titleFallback: null,
    displayTitle: overrides.title ?? "Chat Alpha",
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
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    pinnedAt: null,
    pinSortKey: null,
    isArchived: false,
    archivedAt: null,
    href: `/projects/${projectId}/threads/${id}`,
    isHidden: false,
    environment: {
      id: "e1",
      name: null,
      branchName: null,
      path: "/work",
      isWorktree: false,
      providerId: null,
      workspaceDisplayKind: null,
    },
    experimental_workEnvironmentIds: [],
    host: { id: "h1", name: "Mini", experimental_icon: "Laptop" },
    createdAt: now,
    updatedAt: now,
    lastReadAt: now,
    latestAttentionAt: now,
    experimental_statusChangedAt: now,
    ...overrides,
  };
}

const projectRoot = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work",
  name: "Project One",
};

const subSection = {
  id: "f1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work/Sub",
  name: "Sub Section",
};

const subOverride = {
  id: "f2",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  path: "/work/Loud",
  name: "Loud Section",
};

function renderSidebar(options: {
  pushAvailable: boolean;
  items?: ItemStyles;
  onSetNotifications?: (input: unknown) => unknown;
}) {
  const items = options.items ?? {};
  return renderSlot(
    app.threadLists[0]!,
    {
      activeThreadId: null,
      activeProjectId: null,
      isCompactViewport: false,
      experimental_scrollElement: document.createElement("div"),
      onNavigate() {},
    },
    {
      sidebarThreads: { threads: [makeThread()], projects: [] },
      threadActionRegistrations: options.pushAvailable
        ? [
            {
              key: "push-notifications/level",
              pluginId: "push-notifications",
              title: "Notifications",
              icon: "BellDot",
            },
          ]
        : [],
      rpc: {
        list: () => ({
          roots: [projectRoot],
          folders: [subSection, subOverride],
          bindings: {},
          places: {},
          machines: [{ id: "h1", name: "Mini", status: "connected" }],
        }),
        prefs_get: () => ({ stored: true, prefs: {}, items }),
        folder_notifications_set: (input) =>
          options.onSetNotifications?.(input) ?? {
            ok: true,
            available: true,
            applied: 1,
            preserved: 0,
          },
      },
    },
  );
}

describe("hierarchical folder notifications UI", () => {
  it("hides Notifications submenu and muted badges when push-notifications plugin is inactive", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const view = renderSidebar({
      pushAvailable: false,
      items: { [projectKey("p1")]: { notifications: "muted" } },
    });

    await waitFor(() => {
      expect(view.getByText("Project One")).toBeTruthy();
    });

    // No muted bell badge when push-notifications is unavailable.
    expect(document.querySelector(".pf-muted-badge")).toBeNull();

    // Open Project menu via right-click on the heading.
    const heading = view.getByText("Project One").closest(".pf-heading") as HTMLElement;
    await act(async () => {
      fireEvent.contextMenu(heading);
    });

    await waitFor(() => {
      expect(document.querySelector('[role="menu"]')).toBeTruthy();
    });
    expect(document.body.textContent).not.toContain("Уведомления");
  });

  it("shows muted badges for self and inherited nodes (excluding explicit overrides) and sends folder_notifications_set", async () => {
    localStorage.setItem("project-folders:language", "ru");
    const setSpy = vi.fn(() => ({
      ok: true,
      available: true,
      applied: 1,
      preserved: 0,
    }));

    const view = renderSidebar({
      pushAvailable: true,
      items: {
        [projectKey("p1")]: { notifications: "muted" },
        [folderKey("f2")]: { notifications: "all" },
      },
      onSetNotifications: setSpy,
    });

    await waitFor(() => {
      expect(view.getByText("Project One")).toBeTruthy();
      expect(view.getByText("Sub Section")).toBeTruthy();
      expect(view.getByText("Loud Section")).toBeTruthy();
    });

    const projectHeading = view
      .getByText("Project One")
      .closest(".pf-heading") as HTMLElement;
    const subHeading = view
      .getByText("Sub Section")
      .closest(".pf-heading") as HTMLElement;
    const loudHeading = view
      .getByText("Loud Section")
      .closest(".pf-heading") as HTMLElement;

    // Project has own muted badge; Sub inherits muted badge; Loud overrides to all so no muted badge.
    expect(
      projectHeading.querySelector('.pf-muted-badge[data-pf-muted-source="self"]'),
    ).toBeTruthy();
    expect(
      subHeading.querySelector('.pf-muted-badge[data-pf-muted-source="ancestor"]'),
    ).toBeTruthy();
    expect(loudHeading.querySelector(".pf-muted-badge")).toBeNull();

    // Open Sub Section menu and inspect inherited submenu options.
    await act(async () => {
      fireEvent.contextMenu(subHeading);
    });
    const subTrigger = await waitFor(() => {
      const trigger = Array.from(
        document.querySelectorAll('[role="menuitem"]'),
      ).find((el) => el.textContent?.includes("Уведомления")) as
        | HTMLElement
        | undefined;
      expect(trigger).toBeTruthy();
      return trigger!;
    });

    await act(async () => {
      fireEvent.pointerMove(subTrigger);
      fireEvent.keyDown(subTrigger, { key: "ArrowRight" });
    });

    await waitFor(() => {
      const menus = document.querySelectorAll('[role="menu"]');
      expect(menus.length).toBeGreaterThanOrEqual(2);
      const subMenuText = menus[menus.length - 1]!.textContent ?? "";
      expect(subMenuText).toContain("Как выше (Без звука)");
      expect(subMenuText).toContain("Все события");
      expect(subMenuText).toContain("Только если нужен ответ");
      expect(subMenuText).toContain("Без звука");
    });

    // Click "Все события" on Sub Section -> calls folder_notifications_set and removes inherited muted badge optimistically.
    const allItem = Array.from(document.querySelectorAll('[role="menuitem"]')).find(
      (el) => el.textContent?.trim() === "Все события",
    ) as HTMLElement;
    expect(allItem).toBeTruthy();
    await act(async () => {
      fireEvent.click(allItem);
    });

    await waitFor(() => {
      expect(setSpy).toHaveBeenCalledWith({
        projectId: "p1",
        folderId: "f1",
        level: "all",
      });
    });
    await waitFor(() => {
      expect(subHeading.querySelector(".pf-muted-badge")).toBeNull();
    });
  });

  it("localizes folder notifications submenu in German", async () => {
    localStorage.setItem("project-folders:language", "de");
    const view = renderSidebar({
      pushAvailable: true,
      items: { [projectKey("p1")]: { notifications: "muted" } },
    });

    await waitFor(() => {
      expect(view.getByText("Sub Section")).toBeTruthy();
    });
    const subHeading = view
      .getByText("Sub Section")
      .closest(".pf-heading") as HTMLElement;
    await act(async () => {
      fireEvent.contextMenu(subHeading);
    });
    const subTrigger = await waitFor(() => {
      const trigger = Array.from(
        document.querySelectorAll('[role="menuitem"]'),
      ).find((el) => el.textContent?.includes("Benachrichtigungen")) as
        | HTMLElement
        | undefined;
      expect(trigger).toBeTruthy();
      return trigger!;
    });
    await act(async () => {
      fireEvent.pointerMove(subTrigger);
      fireEvent.keyDown(subTrigger, { key: "ArrowRight" });
    });
    await waitFor(() => {
      const menus = document.querySelectorAll('[role="menu"]');
      expect(menus.length).toBeGreaterThanOrEqual(2);
      const subMenuText = menus[menus.length - 1]!.textContent ?? "";
      expect(subMenuText).toContain("Wie übergeordnet (Stummgeschaltet)");
      expect(subMenuText).toContain("Alle Aktivitäten");
      expect(subMenuText).toContain("Nur bei Rückfrage");
      expect(subMenuText).toContain("Stummgeschaltet");
    });
  });
});
