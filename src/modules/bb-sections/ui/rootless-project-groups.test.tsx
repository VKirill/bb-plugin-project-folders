// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { defaultPrefs } from "../../../../preferences";
import { installTestMatchMedia } from "../../../../test-match-media";

vi.mock("../../../../prefs-store", () => ({
  usePrefs: () => ({
    prefs: {
      ...defaultPrefs,
      chatList: {
        ...defaultPrefs.chatList,
        sort: "title",
      },
    },
    items: {},
    loaded: true,
    savePrefs: vi.fn(),
    saveItem: vi.fn(),
  }),
}));

beforeAll(async () => {
  installTestMatchMedia();
  await loadPluginApp(() => import("../../../../app"));
}, 60_000);

beforeEach(() => {
  installTestMatchMedia();
  localStorage.clear();
});

afterEach(cleanup);

const makeThread = (
  overrides: Partial<PluginSidebarThread> & { id: string; projectId: string },
): PluginSidebarThread => ({
  title: overrides.id,
  titleFallback: null,
  displayTitle: overrides.title ?? overrides.id,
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
  href: `/projects/${overrides.projectId}/threads/${overrides.id}`,
  isHidden: false,
  environment: null,
  experimental_workEnvironmentIds: [],
  host: null,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  lastReadAt: null,
  latestAttentionAt: Date.now(),
  experimental_statusChangedAt: 0,
  ...overrides,
});

it("renders imported groups under both standard projects and rootless/personal projects without duplicating chats", async () => {
  const app = await loadPluginApp(() => import("../../../../app"));
  const threads: PluginSidebarThread[] = [
    makeThread({
      id: "t_be",
      projectId: "p1",
      sectionId: "sec_be",
      title: "Backend chat",
    }),
    makeThread({
      id: "t_root",
      projectId: "p1",
      title: "Project root chat",
    }),
    makeThread({
      id: "t_inbox",
      projectId: "p_personal",
      sectionId: "sec_inbox",
      title: "Personal sectioned chat",
    }),
    makeThread({
      id: "t_loose",
      projectId: "p_personal",
      title: "Personal root chat",
    }),
  ];

  const view = renderSlot(
    app.threadLists[0]!,
    {
      activeThreadId: null,
      activeProjectId: null,
      isCompactViewport: false,
      onNavigate: () => {},
      experimental_scrollElement: document.createElement("div"),
    },
    {
      sidebarThreads: {
        status: "ready",
        projects: [
          {
            id: "p1",
            name: "Main App",
            isPersonal: false,
            href: "/projects/p1",
            settingsHref: "/projects/p1/settings",
          },
          {
            id: "p_personal",
            name: "Personal",
            isPersonal: true,
            href: "/projects/p_personal",
            settingsHref: "/projects/p_personal/settings",
          },
        ],
        threads,
      },
      rpc: {
        list: () => ({
          roots: [
            {
              id: "p1",
              projectId: "p1",
              hostId: "h1",
              parentId: null,
              name: "Main App",
              path: "/work/main",
            },
          ],
          folders: [
            {
              id: "grp_be",
              projectId: "p1",
              hostId: "h1",
              parentId: null,
              name: "Backend",
              path: "@group/grp_be",
              kind: "group",
              sort: 0,
            },
            {
              id: "grp_inbox",
              projectId: "p_personal",
              hostId: "",
              parentId: null,
              name: "Inbox",
              path: "@group/grp_inbox",
              kind: "group",
              sort: 0,
            },
          ],
          bindings: {},
          places: {
            t_be: "grp_be",
            t_inbox: "grp_inbox",
          },
          machines: [{ id: "h1", name: "Mac", connected: true }],
          errors: [],
        }),
      } as never,
    },
  );

  await waitFor(() => {
    expect(view.getByText("Backend")).toBeTruthy();
    expect(view.getByText("Inbox")).toBeTruthy();
  });

  // Every thread appears exactly once (sectioned chats are inside their group, not duplicated at root).
  expect(view.getAllByText("Backend chat")).toHaveLength(1);
  expect(view.getAllByText("Project root chat")).toHaveLength(1);
  expect(view.getAllByText("Personal sectioned chat")).toHaveLength(1);
  expect(view.getAllByText("Personal root chat")).toHaveLength(1);
});
