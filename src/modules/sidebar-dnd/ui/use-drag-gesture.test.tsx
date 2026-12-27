// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hitRow, useDragGesture, type DragPoint } from "./use-drag-gesture";

const originalHit = document.elementFromPoint;
afterEach(() => {
  cleanup();
  document.elementFromPoint = originalHit;
  vi.restoreAllMocks();
});

const start = { button: 0, pointerId: 7, clientX: 20, clientY: 40 };
const release = { ...start, clientY: 90 };

function harness() {
  const drop = vi.fn();
  const click = vi.fn();
  const scrollElement = document.createElement("div");
  scrollElement.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
  function List() {
    const drag = useDragGesture<string, DragPoint>({
      disabled: false,
      scrollElement,
      resolve: (_, point) => point,
      onDrop: drop,
    });
    return (
      <>
        <div
          onPointerDown={(event) => drag.begin(event, "source")}
          onClick={() => !drag.shouldSuppressClick() && click()}
        >
          Source
        </div>
        <div
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onPointerCancel={(e) => e.stopPropagation()}
        >
          Target
        </div>
        {drag.isDragging && <span>Dragging</span>}
      </>
    );
  }
  const view = render(<List />);
  const source = view.getByText("Source");
  const target = view.getByText("Target");
  return { ...view, source, target, drop, click };
}

describe("sidebar drag gestures", () => {
  it("uses the actual release point when no pointermove reached the list", () => {
    const { source, target, drop, click } = harness();
    fireEvent.pointerDown(source, start);
    fireEvent.pointerUp(target, { ...start, clientX: 23, clientY: 44 });
    expect(drop).toHaveBeenCalledExactlyOnceWith({
      x: 23,
      y: 44,
      outsideSidebar: false,
    });
    fireEvent.click(source);
    expect(click).not.toHaveBeenCalled();
    expect(document.body.classList.contains("pf-place-dragging")).toBe(false);
  });

  it("keeps clicks, touch, and modified presses out of the drag path", () => {
    const { source, target, drop, click } = harness();
    fireEvent.pointerDown(source, start);
    fireEvent.pointerUp(target, { ...start, clientY: 44 });
    fireEvent.click(source);
    expect(click).toHaveBeenCalledOnce();
    for (const patch of [
      { pointerType: "touch" },
      { shiftKey: true },
      { ctrlKey: true },
    ]) {
      fireEvent.pointerDown(source, { ...start, ...patch });
      fireEvent.pointerMove(target, release);
      fireEvent.pointerUp(target, release);
    }
    expect(drop).not.toHaveBeenCalled();
  });

  it("tracks moves and releases even when the target stops bubbling", () => {
    const { source, target, drop, queryByText } = harness();
    fireEvent.pointerDown(source, start);
    fireEvent.pointerMove(target, release);
    expect(queryByText("Dragging")).not.toBeNull();
    fireEvent.pointerUp(target, { ...release, pointerId: 9 });
    expect(drop).not.toHaveBeenCalled();
    fireEvent.pointerUp(target, { ...release, clientY: 100 });
    expect(queryByText("Dragging")).toBeNull();
    expect(drop).toHaveBeenCalledExactlyOnceWith({
      x: 20,
      y: 100,
      outsideSidebar: false,
    });
  });

  it("does not consume the host's outside-sidebar pointer events", () => {
    const { source, drop } = harness();
    const outside = { ...release, clientX: 250 };
    expect(fireEvent.pointerDown(source, start)).toBe(true);
    expect(fireEvent.pointerMove(window, outside)).toBe(true);
    expect(fireEvent.pointerUp(window, outside)).toBe(true);
    expect(drop).toHaveBeenCalledWith({ x: 250, y: 90, outsideSidebar: true });
  });

  it.each(["cancel", "blur", "Escape", "unmount"])(
    "cleans up listeners and auto-scroll on %s",
    (reason) => {
      const { source, target, drop, unmount } = harness();
      const stopFrame = vi.spyOn(window, "cancelAnimationFrame");
      fireEvent.pointerDown(source, start);
      fireEvent.pointerMove(target, { ...release, clientY: 195 });
      expect(document.body.classList.contains("pf-place-dragging")).toBe(true);
      if (reason === "cancel") fireEvent.pointerCancel(target, release);
      if (reason === "blur") fireEvent.blur(window);
      if (reason === "Escape") fireEvent.keyDown(window, { key: "Escape" });
      if (reason === "unmount") unmount();
      expect(stopFrame).toHaveBeenCalled();
      expect(document.body.classList.contains("pf-place-dragging")).toBe(false);
      fireEvent.pointerUp(window, release);
      expect(drop).not.toHaveBeenCalled();
    },
  );
});

it("uses the chat container for empty space and Show all, but prefers rows and skips unrelated controls", () => {
  const view = render(
    <div data-pf-chat-container="section">
      <div data-pf-thread-id="chat">
        <a>Title</a>
      </div>
      <div data-pf-drop-key="nested">Heading</div>
      <span>Gutter</span>
      <button className="pf-show-more">
        <span>Show all</span>
      </button>
      <button>
        <span>Action</span>
      </button>
      <a>Unrelated link</a>
    </div>,
  );
  const at = (text: string) => {
    document.elementFromPoint = () => view.getByText(text);
    return hitRow(20, 45);
  };
  const container = { key: "section", thread: false, fraction: 0.5 };
  expect(at("Gutter")).toEqual(container);
  expect(at("Show all")).toEqual(container);
  expect(at("Heading")).toEqual({ ...container, key: "nested" });
  expect(at("Title")).toEqual({ ...container, key: "chat", thread: true });
  expect(at("Action")).toBeNull();
  expect(at("Unrelated link")).toBeNull();
});
