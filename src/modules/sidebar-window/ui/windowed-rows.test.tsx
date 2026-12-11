// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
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
});
