// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { defaultPrefs } from "./preferences";
import { installTestMatchMedia, setCompactViewport } from "./test-match-media";

vi.mock("./prefs-store", () => ({
  usePrefs: () => ({
    prefs: { ...defaultPrefs },
    items: {},
    loaded: true,
    savePrefs: vi.fn(),
    saveItem: vi.fn(),
  }),
}));

let app: Awaited<ReturnType<typeof loadPluginApp>>;
beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("./app"));
}, 60_000);

beforeEach(() => {
  installTestMatchMedia();
  localStorage.clear();
  localStorage.setItem("project-folders:language", "ru");
});

afterEach(() => {
  setCompactViewport(false);
  cleanup();
  localStorage.clear();
});

function mountTree() {
  return renderSlot(
    app.threadLists[0]!,
    { activeThreadId: null, onNavigate() {} },
    {
      sidebarThreads: {
        status: "ready",
        threads: [],
        projects: [
          {
            id: "p1",
            name: "Main App",
            isPersonal: false,
            href: "/projects/p1",
          },
        ],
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
              id: "sec_backend",
              projectId: "p1",
              hostId: "h1",
              parentId: null,
              name: "Backend",
              path: "/work/main/backend",
            },
          ],
          bindings: {},
          places: {},
          machines: [{ id: "h1", name: "Mac", connected: true }],
          errors: [],
        }),
      } as never,
    },
  );
}

it("navigates project rows to the plugin's own settings page", async () => {
  const view = mountTree();
  await waitFor(() => expect(view.getByText("Main App")).toBeTruthy());

  const trigger = view.getByRole("button", {
    name: "Действия чата: Main App",
  });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });

  const item = await view.findByRole("menuitem", {
    name: "Настройки проекта",
  });
  // The item must navigate inside the plugin panel (sidebar tree stays put),
  // not out to bb's own settings page via a plain link.
  expect(item.tagName).not.toBe("A");
  fireEvent.click(item);
  expect(
    view.inspection.navigateCalls.some(
      (c) =>
        c.method === "toPluginPanel" &&
        JSON.stringify(c).includes("project-settings/p1"),
    ),
  ).toBe(true);
  view.lifecycle.unmount();
});

it("opens project settings from a search result without clearing the sidebar search", async () => {
  const view = mountTree();
  await view.findByText("Backend");
  const search = view.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(search, { target: { value: "Backend" } });

  fireEvent.pointerDown(
    view.getByRole("button", { name: "Действия чата: Main App" }),
    { button: 0, ctrlKey: false },
  );
  fireEvent.click(await view.findByRole("menuitem", { name: "Настройки проекта" }));

  expect(view.inspection.navigateCalls).toEqual(
    expect.arrayContaining([expect.objectContaining({ method: "toPluginPanel" })]),
  );
  expect(JSON.stringify(view.inspection.navigateCalls)).toContain("project-settings/p1");
  expect(search.value).toBe("Backend");
  expect(view.getByText("Backend")).toBeTruthy();
  view.lifecycle.unmount();
});

it("keeps the project settings item out of section rows' menus", async () => {
  const view = mountTree();
  await waitFor(() => expect(view.getByText("Backend")).toBeTruthy());

  const trigger = view.getByRole("button", { name: "Действия чата: Backend" });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  await view.findByRole("menu");
  expect(
    view.queryByRole("menuitem", { name: "Настройки проекта" }),
  ).toBeNull();
  view.lifecycle.unmount();
});

it("navigates from the compact sheet too", async () => {
  setCompactViewport(true);
  const view = mountTree();
  await waitFor(() => expect(view.getByText("Main App")).toBeTruthy());

  const trigger = await view.findByRole("button", {
    name: "Действия чата: Main App",
  });
  fireEvent.click(trigger);

  const item = await view.findByRole("menuitem", {
    name: "Настройки проекта",
  });
  fireEvent.click(item);
  expect(
    view.inspection.navigateCalls.some(
      (c) =>
        c.method === "toPluginPanel" &&
        JSON.stringify(c).includes("project-settings/p1"),
    ),
  ).toBe(true);
  view.lifecycle.unmount();
});