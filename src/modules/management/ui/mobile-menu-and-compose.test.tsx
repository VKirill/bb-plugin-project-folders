// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { installTestMatchMedia } from "../../../../test-match-media";

let app: Awaited<ReturnType<typeof loadPluginApp>>;

beforeAll(async () => {
  installTestMatchMedia();
  app = await loadPluginApp(() => import("../../../../app"));
});

afterEach(() => {
  installTestMatchMedia();
  cleanup();
});

const root = {
  id: "p1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  name: "BB-service",
  path: "/work/bb",
};

const section = {
  id: "f1",
  projectId: "p1",
  hostId: "h1",
  parentId: null,
  name: "project-folders",
  path: "/work/bb/project-folders",
};

const group = {
  id: "g1",
  projectId: "p1",
  hostId: "h1",
  parentId: "f1",
  name: "PR",
  path: "@group/g1",
  kind: "group" as const,
};

describe("mobile folder drawer & new-chat target clarity", () => {
  it("collapses submenus into drill-down steps with Back and puts New chat at the bottom on mobile", async () => {
    // Simulate a compact mobile viewport (max-width: 767px matches true).
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: /max-width:\s*76[78]px|pointer:\s*coarse/i.test(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }),
    });

    const view = renderSlot(
      app.threadLists[0]!,
      {
        activeThreadId: null,
        activeProjectId: null,
        isCompactViewport: true,
        onNavigate() {},
        experimental_scrollElement: document.createElement("div"),
      },
      {
        sidebarThreads: { threads: [], projects: [{ id: "p1", name: "BB-service", isPersonal: false, href: "/projects/p1", settingsHref: "/projects/p1/settings" }] },
        rpc: {
          list: () => ({
            folders: [section, group],
            roots: [root],
            bindings: {},
            places: {},
            sectionIds: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac mini", connected: true }],
          }),
        },
      },
    );

    await view.findByText("BB-service");
    const moreBtn = document.querySelector(
      'button[aria-label$=": BB-service"]',
    ) as HTMLButtonElement;
    expect(moreBtn).toBeTruthy();
    fireEvent.click(moreBtn);

    // Submenu options are NOT dumped inline on mobile; only the single trigger row appears.
    await waitFor(() => expect(view.getByText("Sorting")).toBeTruthy(), { timeout: 1000 });
    expect(view.queryByText("Recent activity")).toBeNull();
    expect(view.queryByText("Active first")).toBeNull();

    // Primary New chat button sits in the bottom thumb-zone wrapper.
    const primaryCta = document.querySelector(".pf-mobile-primary-cta");
    expect(primaryCta?.textContent).toContain("New chat");

    // Tapping Sorting drills into the submenu step with a Back button.
    fireEvent.click(view.getByText("Sorting"));
    await waitFor(() => expect(view.getByText("Recent activity")).toBeTruthy(), { timeout: 1000 });
    expect(view.getByText("Active first")).toBeTruthy();
    expect(view.getByText("Back")).toBeTruthy();

    // Tapping Back returns to the root drawer menu.
    fireEvent.click(view.getByText("Back"));
    await waitFor(() => expect(view.queryByText("Recent activity")).toBeNull(), { timeout: 1000 });
    expect(view.getByText("Sorting")).toBeTruthy();

    view.lifecycle.unmount();
  });

  it("shows the full group breadcrumb and marks the chosen group (not project root) on the New chat screen", async () => {
    const view = renderSlot(
      app.navPanels[0]!,
      { subPath: "chat/p1/g1" },
      {
        rpc: {
          list: () => ({
            folders: [section, group],
            roots: [root],
            bindings: {},
            places: {},
            sectionIds: {},
            errors: [],
            machines: [{ id: "h1", name: "Mac mini", connected: true }],
          }),
          execution_launch_read: () => ({
            effective: {},
            place: { hostId: "h1", path: "/work/bb/project-folders" },
          }),
        },
      },
    );

    const targetBar = await view.findByTestId("pf-compose-target");
    expect(targetBar.textContent).toContain("The chat will start in:");
    expect(targetBar.textContent).toContain("BB-service / project-folders / PR");
    expect(targetBar.textContent).toContain("Mac mini");
    expect(targetBar.textContent).toContain("/work/bb/project-folders");

    // Opening the destination switcher marks PR with ✓ and NOT the project root.
    const trigger = targetBar.querySelector(
      ".pf-compose-target-trigger",
    ) as HTMLButtonElement;
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(trigger);

    await waitFor(() => {
      const items = Array.from(document.querySelectorAll('[role="menuitem"]'));
      const prItem = items.find((el) => el.textContent?.includes("PR"));
      const rootItem = items.find((el) => el.textContent?.includes("BB-service"));
      expect(prItem?.textContent).toContain("✓");
      expect(rootItem?.textContent).not.toContain("✓");
    });

    view.lifecycle.unmount();
  });
});
