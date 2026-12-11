import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { pfDebug } from "../../../shared/ui/debug-log";
import {
  DEFAULT_ROW_HEIGHT_PX,
  WINDOW_ROW_THRESHOLD,
  computeWindowRange,
  type WindowRangeResult,
} from "../models/window-range";

export interface WindowedRowsProps<T> {
  group: string;
  items: readonly T[];
  scrollElement: HTMLElement | null | undefined;
  pinnedIndices?: readonly number[];
  getItemKey?: (item: T) => string;
  pinnedKeys?: readonly string[];
  renderItem: (item: T, index: number) => ReactNode;
}

export function WindowedRows<T>({
  group,
  items,
  scrollElement,
  pinnedIndices = [],
  getItemKey,
  pinnedKeys,
  renderItem,
}: WindowedRowsProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rowHeightRef = useRef(DEFAULT_ROW_HEIGHT_PX);
  const lastLoggedRef = useRef("");
  const shouldWindow =
    items.length > WINDOW_ROW_THRESHOLD && Boolean(scrollElement);

  const resolvedPinnedIndices = (() => {
    if (pinnedKeys && getItemKey) {
      if (pinnedKeys.length === 0) return [];
      const wanted = new Set(pinnedKeys);
      const out: number[] = [];
      for (let i = 0; i < items.length; i++) {
        if (wanted.has(getItemKey(items[i]!))) {
          out.push(i);
        }
      }
      return out;
    }
    return pinnedIndices;
  })();

  const [range, setRange] = useState<WindowRangeResult>(() => ({
    windowed: false,
    from: 0,
    to: items.length,
    beforePinned: [],
    afterPinned: [],
    topSpacerPx: 0,
    bottomSpacerPx: 0,
  }));

  const pinnedKey =
    pinnedKeys && getItemKey
      ? pinnedKeys.join(",")
      : resolvedPinnedIndices.join(",");
  const pinnedRef = useRef(resolvedPinnedIndices);
  pinnedRef.current = resolvedPinnedIndices;

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const firstRow = container.querySelector<HTMLElement>(".pf-thread");
    if (firstRow) {
      const measured = firstRow.getBoundingClientRect().height;
      if (measured >= 16 && measured <= 160) {
        rowHeightRef.current = measured;
      }
    }
  }, [items.length]);

  useLayoutEffect(() => {
    if (!shouldWindow || !scrollElement) {
      setRange({
        windowed: false,
        from: 0,
        to: items.length,
        beforePinned: [],
        afterPinned: [],
        topSpacerPx: 0,
        bottomSpacerPx: 0,
      });
      return;
    }

    let rafId: number | null = null;

    const recompute = () => {
      rafId = null;
      const container = containerRef.current;
      if (!container) return;
      const viewportRect = scrollElement.getBoundingClientRect();
      const listRect = container.getBoundingClientRect();
      const next = computeWindowRange({
        total: items.length,
        rowHeight: rowHeightRef.current,
        listTop: listRect.top,
        viewportTop: viewportRect.top,
        viewportBottom: viewportRect.bottom,
        pinnedIndices: pinnedRef.current,
      });
      setRange((prev) => {
        if (
          prev.windowed === next.windowed &&
          prev.from === next.from &&
          prev.to === next.to &&
          prev.topSpacerPx === next.topSpacerPx &&
          prev.bottomSpacerPx === next.bottomSpacerPx &&
          prev.beforePinned.length === next.beforePinned.length &&
          prev.afterPinned.length === next.afterPinned.length &&
          prev.beforePinned.every((idx, i) => idx === next.beforePinned[i]) &&
          prev.afterPinned.every((idx, i) => idx === next.afterPinned[i])
        ) {
          return prev;
        }
        const logKey = `${next.from}:${next.to}`;
        if (next.windowed && lastLoggedRef.current !== logKey) {
          lastLoggedRef.current = logKey;
          pfDebug("window", "range", { group, from: next.from, to: next.to });
        }
        return next;
      });
    };

    const schedule = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(recompute);
      }
    };

    recompute();
    scrollElement.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined" && containerRef.current) {
      observer = new IntersectionObserver(schedule, {
        root: scrollElement,
        rootMargin: "200px 0px",
      });
      observer.observe(containerRef.current);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      scrollElement.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
    };
  }, [group, items.length, pinnedKey, scrollElement, shouldWindow]);

  if (!shouldWindow || !range.windowed) {
    return (
      <div ref={containerRef} className="pf-window-rows">
        {items.map((item, index) => renderItem(item, index))}
      </div>
    );
  }

  const safeFrom = Math.max(0, Math.min(items.length, range.from));
  const safeTo = Math.max(safeFrom, Math.min(items.length, range.to));
  const beforePinned =
    pinnedKeys && getItemKey
      ? resolvedPinnedIndices.filter((index) => index >= 0 && index < safeFrom)
      : range.beforePinned.filter(
          (index) =>
            index >= 0 && index < safeFrom && items[index] !== undefined,
        );
  const afterPinned =
    pinnedKeys && getItemKey
      ? resolvedPinnedIndices.filter(
          (index) => index >= safeTo && index < items.length,
        )
      : range.afterPinned.filter(
          (index) =>
            index >= safeTo &&
            index < items.length &&
            items[index] !== undefined,
        );

  return (
    <div ref={containerRef} className="pf-window-rows">
      {beforePinned.map((index) => {
        const item = items[index];
        return item === undefined ? null : renderItem(item, index);
      })}
      {range.topSpacerPx > 0 && (
        <div
          className="pf-window-spacer"
          style={{ height: range.topSpacerPx }}
          aria-hidden="true"
        />
      )}
      {items
        .slice(safeFrom, safeTo)
        .map((item, offset) => renderItem(item, safeFrom + offset))}
      {range.bottomSpacerPx > 0 && (
        <div
          className="pf-window-spacer"
          style={{ height: range.bottomSpacerPx }}
          aria-hidden="true"
        />
      )}
      {afterPinned.map((index) => {
        const item = items[index];
        return item === undefined ? null : renderItem(item, index);
      })}
    </div>
  );
}
