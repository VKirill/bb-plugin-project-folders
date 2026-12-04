// @vitest-environment jsdom
import { beforeAll, afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { installTestMatchMedia } from "./test-match-media";
import { defaultPrefs } from "./preferences";
import type { SidebarMode } from "./src/contracts/sidebar-mode";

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

it("switches after preferences load and shows recent chats without pinned priority", async () => {
  const now = Date.now();
  const prefs = { ...defaultPrefs, view: { ...defaultPrefs.view, indent: 24 } };
  const items = { "p:p3": { hidden: true } };
  const settings = { prefs, items, stored: true };
  const loadPrefs = Promise.withResolvers<typeof settings>();
  const savePrefs = vi.fn(() => ({ ok: true }));
  let mode: SidebarMode = "tree";
  const setMode = vi.fn(({ mode: value }: { mode: SidebarMode }) => ({ mode: mode = value }));
  const roots = [{ id: "p1", projectId: "p1", hostId: "h1", parentId: null, path: "/work", name: "Work" }];
  const view = renderSlot(app.threadLists[0]!, { activeThreadId: null, onNavigate() {} }, {
    sidebarThreads: {
      threads: [
        { ...chat("older", "p1", now - 60_000), isPinned: true },
        chat("newer", "p2", now),
        chat("hidden chat", "p3", now),
      ],
      projects: [{ id: "p1", name: "Work" }, { id: "p2", name: "Other" }, { id: "p3", name: "Hidden" }],
    },
    rpc: {
      list: () => ({ folders: [], roots, bindings: {}, errors: [] }),
      prefs_get: () => loadPrefs.promise,
      prefs_save: savePrefs,
      sidebar_mode_get: () => ({ mode }),
      sidebar_mode_set: setMode,
    },
  });

  const chatsButton = view.getByRole("button", { name: "Chats" }) as HTMLButtonElement;
  expect(chatsButton.disabled).toBe(true);
  chatsButton.click();
  expect(setMode).not.toHaveBeenCalled();

  loadPrefs.resolve(settings);
  await view.findByText("Work");
  await vi.waitFor(() => expect(chatsButton.disabled).toBe(false));
  fireEvent.click(chatsButton);
  await view.findByRole("button", { name: "Chats", pressed: true });
  const titles = [...view.baseElement.querySelectorAll(".pf-thread")].map((r) => r.textContent);
  expect(titles[0]).toContain("newer");
  expect(titles[1]).toContain("older");
  expect(view.queryByText("hidden chat")).toBeNull();
  expect(view.baseElement.querySelector(".pf-project")).toBeNull();

  fireEvent.click(view.getByRole("button", { name: "Tree" }));
  await view.findByRole("button", { name: "Tree", pressed: true });
  await view.findByText("Work");
  expect(setMode.mock.calls.map(([input]) => input)).toEqual([{ mode: "chats" }, { mode: "tree" }]);
  expect(savePrefs).not.toHaveBeenCalled();
  view.lifecycle.unmount();
});
