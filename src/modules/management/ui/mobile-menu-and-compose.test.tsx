// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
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
  vi.unstubAllGlobals();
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

function renderSectionComposer() {
  return renderSlot(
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
}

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

  it("uses native BB controls without a duplicate top box and seeds the section environment for a nested group", async () => {
    const view = renderSectionComposer();

    const composer = await waitFor(() =>
      view.getByTestId("bb-new-thread-composer"),
    );
    // No redundant custom header box above BB's native composer.
    expect(view.queryByTestId("pf-compose-target")).toBeNull();
    // Seeds BB's native section environment provider (pointing at the anchor section),
    // avoiding project-checkout's "Unknown checkout" on non-git project roots.
    expect(
      JSON.parse(composer.getAttribute("data-default-environment")!),
    ).toEqual({
      type: "provider",
      environmentProviderId: "section",
      machine: { type: "existing", hostId: "h1" },
      inputs: { folderId: "f1" },
    });

    // Simulate BB's native project control inside the composer so takeover portals our chip.
    const nativeBtn = document.createElement("button");
    nativeBtn.setAttribute("data-promptbox-project-control", "");
    nativeBtn.className = "bb-native-chip";
    composer.appendChild(nativeBtn);

    const chip = await waitFor(() => {
      const btn = document.querySelector(
        '.pf-native-project-slot button[data-promptbox-project-control]',
      ) as HTMLButtonElement | null;
      expect(btn).not.toBeNull();
      return btn!;
    });
    // Compact leaf name stays visible on narrow mobile viewports; full path is in title.
    expect(chip.textContent?.trim()).toBe("PR");
    expect(chip.getAttribute("title")).toBe("BB-service / project-folders / PR");

    // Opening the native chip marks PR with ✓ and NOT the project root.
    fireEvent.pointerDown(chip, { button: 0, ctrlKey: false });
    fireEvent.click(chip);

    await waitFor(() => {
      const items = Array.from(document.querySelectorAll('[role="menuitem"]'));
      const prItem = items.find((el) => el.textContent?.includes("PR"));
      const rootItem = items.find((el) => el.textContent?.includes("BB-service"));
      expect(prItem?.textContent).toContain("✓");
      expect(rootItem?.textContent).not.toContain("✓");
    });

    view.lifecycle.unmount();
  });

  it("allows panel scrolling when BB's editor minimum pushes the footer past the pane", async () => {
    let notifyResize: (() => void) | undefined;
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) {
        notifyResize = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    });

    const view = renderSectionComposer();
    const composer = await view.findByTestId("bb-new-thread-composer");
    const pane = composer.closest<HTMLElement>(".pf-native-compose")!;
    const shell = document.createElement("div");
    const editor = document.createElement("div");
    shell.setAttribute("data-promptbox-shell", "");
    editor.setAttribute("data-promptbox-editor-scroll", "");
    Object.defineProperty(pane, "clientHeight", { value: 200 });
    pane.style.padding = "12px";

    let editorMinimum = 80; // BB 0.51 retains this minimum despite the cap.
    const editorHeight = () =>
      Math.max(
        editorMinimum,
        parseFloat(
          pane.style.getPropertyValue("--composer-editor-available-height"),
        ) || 160,
      );
    Object.defineProperty(editor, "offsetHeight", { get: editorHeight });
    // 145px of non-editor content: banner, actions and footer controls.
    Object.defineProperty(shell, "offsetHeight", {
      get: () => 145 + editorHeight(),
    });
    shell.appendChild(editor);
    composer.appendChild(shell);

    await waitFor(() =>
      expect(pane.getAttribute("data-pf-overflow")).toBe("true"),
    );
    expect(composer.getAttribute("data-layout")).toBe("document");

    // BB 0.52 can honor the cap. A fitting shell should not clip inline popups.
    editorMinimum = 28;
    act(() => notifyResize?.());
    expect(pane.hasAttribute("data-pf-overflow")).toBe(false);

    view.lifecycle.unmount();
  });
});
