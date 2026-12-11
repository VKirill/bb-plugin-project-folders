// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { WindowedRows } from "./windowed-rows";

afterEach(() => {
  cleanup();
});

describe("WindowedRows", () => {
  it("does not pass undefined items when the list shrinks after a pinned trailing row is archived", () => {
    const scrollElement = document.createElement("div");
    scrollElement.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 320,
        left: 0,
        right: 200,
        width: 200,
        height: 320,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const initial = Array.from({ length: 100 }, (_, i) => ({
      id: `t${i}`,
      label: `Chat ${i}`,
    }));
    const seen: string[] = [];

    const { rerender } = render(
      <WindowedRows
        group="g1"
        items={initial}
        scrollElement={scrollElement}
        getItemKey={(item) => item.id}
        pinnedKeys={["t99"]}
        renderItem={(item) => {
          seen.push(item.id);
          return (
            <div key={item.id} className="pf-thread">
              {item.label}
            </div>
          );
        }}
      />,
    );

    expect(seen).toContain("t99");

    // Archive the last item (t99): shrinking from 100 to 99 items must not throw.
    const shrunk = initial.slice(0, 99);
    expect(() =>
      rerender(
        <WindowedRows
          group="g1"
          items={shrunk}
          scrollElement={scrollElement}
          getItemKey={(item) => item.id}
          pinnedKeys={[]}
          renderItem={(item) => (
            <div key={item.id} className="pf-thread">
              {item.label}
            </div>
          )}
        />,
      ),
    ).not.toThrow();

    // Also verify pinnedIndices fallback without pinnedKeys when list shrinks.
    const { rerender: rerenderIndices } = render(
      <WindowedRows
        group="g2"
        items={initial}
        scrollElement={scrollElement}
        pinnedIndices={[99]}
        renderItem={(item) => (
          <div key={item.id} className="pf-thread">
            {item.label}
          </div>
        )}
      />,
    );
    expect(() =>
      rerenderIndices(
        <WindowedRows
          group="g2"
          items={shrunk}
          scrollElement={scrollElement}
          pinnedIndices={[]}
          renderItem={(item) => (
            <div key={item.id} className="pf-thread">
              {item.label}
            </div>
          )}
        />,
      ),
    ).not.toThrow();
  });

  it("measures rows individually and scrolls mixed-height rows accurately", () => {
    const scrollElement = document.createElement("div");
    scrollElement.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 200,
        left: 0,
        right: 200,
        width: 200,
        height: 200,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const items = Array.from({ length: 60 }, (_, i) => ({
      id: `m${i}`,
      height: i < 12 ? 64 : 32,
    }));

    let listTop = 0;
    const { container } = render(
      <WindowedRows
        group="mixed"
        items={items}
        scrollElement={scrollElement}
        getItemKey={(item) => item.id}
        renderItem={(item) => (
          <div
            key={item.id}
            className="pf-thread"
            data-row-id={item.id}
            ref={(el) => {
              if (el) {
                el.getBoundingClientRect = () =>
                  ({
                    top: 0,
                    bottom: item.height,
                    left: 0,
                    right: 200,
                    width: 200,
                    height: item.height,
                    x: 0,
                    y: 0,
                    toJSON: () => ({}),
                  }) as DOMRect;
              }
            }}
          >
            {item.id}
          </div>
        )}
      />,
    );

    const listEl = container.querySelector(".pf-window-rows") as HTMLElement;
    listEl.getBoundingClientRect = () =>
      ({
        top: listTop,
        bottom: listTop + 2304,
        left: 0,
        right: 200,
        width: 200,
        height: 2304,
        x: 0,
        y: listTop,
        toJSON: () => ({}),
      }) as DOMRect;

    const rafCallbacks: FrameRequestCallback[] = [];
    const origRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    };
    try {
      // First pass measures the initial rows (rows 0..11 are 64px tall).
      act(() => {
        scrollElement.dispatchEvent(new Event("scroll"));
        while (rafCallbacks.length) rafCallbacks.shift()!(0);
      });

      // Scroll down 640px: with 10 rows * 64px = 640px, row 10 is at the top of the viewport.
      // (A uniform 32px estimate would have jumped to row 20 and skipped rows 10..11!)
      listTop = -640;
      act(() => {
        scrollElement.dispatchEvent(new Event("scroll"));
        while (rafCallbacks.length) rafCallbacks.shift()!(0);
      });

      const renderedIds = Array.from(
        container.querySelectorAll<HTMLElement>("[data-row-id]"),
      ).map((el) => el.dataset.rowId);

      // Overscan 8 means rows from index 2 (10 - 8) onward are mounted; rows 0..1 are hidden (2 * 64 = 128px).
      expect(renderedIds).toContain("m10");
      expect(renderedIds).toContain("m11");
      expect(renderedIds).toContain("m12");
      expect(renderedIds).not.toContain("m0");
      const topSpacer = container.querySelector(".pf-window-spacer") as HTMLElement;
      expect(topSpacer.style.height).toBe("128px");
    } finally {
      globalThis.requestAnimationFrame = origRaf;
    }
  });
});
