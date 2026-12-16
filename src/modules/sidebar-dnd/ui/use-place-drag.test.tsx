// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { PluginComposerApi } from "@get-bb/plugin-sdk/app";
import type { Folder } from "../../../../server";
import {
  _resetComposerRegistryForTests,
  registerComposerTarget,
} from "../../sidebar-actions/ui/composer-registry";
import { PlaceDragGhost } from "./place-drag-ghost";
import { usePlaceDrag, type DraggablePlaceItem } from "./use-place-drag";

function makeItem(): DraggablePlaceItem {
  const folder: Folder = {
    id: "fld_sec",
    projectId: "proj_1",
    hostId: "host_1",
    parentId: null,
    name: "Backend",
    path: "/work/backend",
  };
  return {
    folder,
    root: false,
    group: false,
    label: "Backend",
  };
}

function makeComposer(key: string): PluginComposerApi {
  return {
    key,
    scope: { kind: "thread", threadId: "thr_1", projectId: "proj_1" },
    insert: vi.fn(),
    focus: vi.fn(),
  } as unknown as PluginComposerApi;
}

describe("usePlaceDrag", () => {
  afterEach(() => {
    cleanup();
    _resetComposerRegistryForTests();
    document.body.className = "";
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  function renderHarness(onDropComposer: (item: DraggablePlaceItem, composer: PluginComposerApi) => void) {
    const item = makeItem();
    const onToggle = vi.fn();
    function Harness() {
      const drag = usePlaceDrag({
        disabled: false,
        onDropComposer,
      });
      return (
        <>
          <div
            data-testid="heading"
            onPointerDown={(e) => drag.onPointerDown(e, item)}
          >
            <button
              type="button"
              className="pf-label"
              onClick={() => {
                if (drag.shouldSuppressClick()) return;
                onToggle();
              }}
            >
              Backend
            </button>
            <button type="button" className="pf-icon" data-testid="new-chat">
              +
            </button>
          </div>
          <PlaceDragGhost drag={drag.activeDrag} />
        </>
      );
    }
    const view = render(<Harness />);
    return { ...view, item, onToggle };
  }

  it("highlights composer shell on hover, drops into that composer, and suppresses click", () => {
    const shell = document.createElement("div");
    shell.setAttribute("data-promptbox-shell", "");
    const editor = document.createElement("div");
    shell.append(editor);
    document.body.append(shell);

    const composer = makeComposer("thread:1");
    registerComposerTarget(composer, shell);

    document.elementsFromPoint = vi.fn((x: number) =>
      x >= 300 ? [editor, shell] : [document.body],
    );

    const onDrop = vi.fn();
    const { getByText, onToggle } = renderHarness(onDrop);
    const labelBtn = getByText("Backend");

    fireEvent.pointerDown(labelBtn, { button: 0, clientX: 20, clientY: 20, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 40, pointerId: 1 });
    expect(shell.classList.contains("pf-composer-drop-active")).toBe(false);
    expect(document.querySelector(".pf-drag-ghost")).not.toBeNull();

    fireEvent.pointerMove(window, { clientX: 350, clientY: 80, pointerId: 1 });
    expect(shell.classList.contains("pf-composer-drop-active")).toBe(true);
    expect(document.querySelector(".pf-drag-ghost-ready")).not.toBeNull();

    fireEvent.pointerUp(window, { clientX: 350, clientY: 80, pointerId: 1 });
    expect(shell.classList.contains("pf-composer-drop-active")).toBe(false);
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop.mock.calls[0]![1]).toBe(composer);

    // Immediate synthetic click after drag must not toggle expand/collapse.
    fireEvent.click(labelBtn);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("allows normal clicks without dragging and ignores auxiliary icon buttons", () => {
    const onDrop = vi.fn();
    const { getByText, getByTestId, onToggle } = renderHarness(onDrop);
    const labelBtn = getByText("Backend");

    fireEvent.pointerDown(labelBtn, { button: 0, clientX: 20, clientY: 20, pointerId: 2 });
    fireEvent.pointerMove(window, { clientX: 22, clientY: 21, pointerId: 2 });
    fireEvent.pointerUp(window, { clientX: 22, clientY: 21, pointerId: 2 });
    fireEvent.click(labelBtn);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onDrop).not.toHaveBeenCalled();

    const newChatBtn = getByTestId("new-chat");
    fireEvent.pointerDown(newChatBtn, { button: 0, clientX: 10, clientY: 10, pointerId: 3 });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 200, pointerId: 3 });
    expect(document.querySelector(".pf-drag-ghost")).toBeNull();
    fireEvent.pointerUp(window, { clientX: 200, clientY: 200, pointerId: 3 });
  });

  it("cancels drag and clears highlight on Escape", () => {
    const shell = document.createElement("div");
    shell.setAttribute("data-promptbox-shell", "");
    document.body.append(shell);
    const composer = makeComposer("thread:esc");
    registerComposerTarget(composer, shell);
    document.elementsFromPoint = vi.fn(() => [shell]);

    const onDrop = vi.fn();
    const { getByText } = renderHarness(onDrop);
    const labelBtn = getByText("Backend");

    fireEvent.pointerDown(labelBtn, { button: 0, clientX: 10, clientY: 10, pointerId: 4 });
    fireEvent.pointerMove(window, { clientX: 100, clientY: 100, pointerId: 4 });
    expect(shell.classList.contains("pf-composer-drop-active")).toBe(true);

    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(shell.classList.contains("pf-composer-drop-active")).toBe(false);
    expect(document.querySelector(".pf-drag-ghost")).toBeNull();
    expect(onDrop).not.toHaveBeenCalled();
  });
});
