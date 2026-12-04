// @vitest-environment jsdom
import { beforeAll, afterEach, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { installTestMatchMedia } from "./test-match-media";
import { defaultPrefs } from "./preferences";

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
}, 60_000);
afterEach(() => { cleanup(); localStorage.clear(); });

const chat = (id: string, projectId: string, at: number) =>
  ({
    id, projectId, title: id, titleFallback: null, parentThreadId: null,
    sectionId: null, originKind: null, originPluginId: null, providerId: "codex",
    hasPendingInteraction: false,
    activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0, goals: 0 },
    indicator: "none", indicatorLabel: null, isUnread: false, isPinned: false, isArchived: false,
    environment: null, host: { id: "h1", name: "Mini" },
    createdAt: at, updatedAt: at, lastReadAt: at, latestAttentionAt: at,
  }) as unknown as PluginSidebarThread;

it("«Чаты» lists recent chats of every shown project without the tree", async () => {
  const now = Date.now();
  const prefs = { ...defaultPrefs, view: { ...defaultPrefs.view, mode: "chats" as const } };
  const roots = [{ id: "p1", projectId: "p1", hostId: "h1", parentId: null, path: "/work", name: "Work" }];
  const view = renderSlot(app.threadLists[0]!, { activeThreadId: null, onNavigate() {} }, {
    sidebarThreads: {
      threads: [chat("older", "p1", now - 60_000), chat("newer", "p2", now), chat("secret", "p3", now)],
      projects: [{ id: "p1", name: "Work" }, { id: "p2", name: "Other" }, { id: "p3", name: "Hidden" }],
    },
    rpc: {
      list: () => ({ folders: [], roots, bindings: {}, errors: [] }),
      prefs_get: () => ({ prefs, items: { "p:p3": { hidden: true } }, stored: true }),
    },
  });
  await view.findByRole("button", { name: /Chats/, pressed: true });
  await view.findByText("newer");
  const titles = [...view.baseElement.querySelectorAll(".pf-thread")].map((r) => r.textContent);
  expect(titles[0]).toContain("newer");
  expect(titles[1]).toContain("older");
  expect(view.queryByText("secret")).toBeNull();
  expect(view.baseElement.querySelector(".pf-project")).toBeNull();
  view.lifecycle.unmount();
});

