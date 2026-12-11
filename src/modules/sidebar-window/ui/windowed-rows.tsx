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
  const measuredHeightsRef = useRef(new Map<string, number>());
  const recomputeRef = useRef<(() => void) | null>(null);
  const lastLoggedRef = useRef("");
  const shouldWindow =
    items.length > WINDOW_ROW_THRESHOLD && Boolean(scrollElement);

  const itemKeys = items.map((item, index) =>
    getItemKey ? getItemKey(item) : String(index),
  );
  const itemKeysRef = useRef(itemKeys);
  itemKeysRef.current = itemKeys;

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

  const renderedIndices =
    !shouldWindow || !range.windowed
      ? Array.from({ length: items.length }, (_, i) => i)
      : [
          ...beforePinned,
          ...Array.from({ length: safeTo - safeFrom }, (_, offset) => safeFrom + offset),
          ...afterPinned,
        ];
  const renderedIndicesRef = useRef(renderedIndices);
  renderedIndicesRef.current = renderedIndices;
  const renderedSignature = `${range.windowed ? 1 : 0}:${safeFrom}:${safeTo}:${beforePinned.join(",")}:${afterPinned.join(",")}:${items.length}`;

  const measureRenderedRows = (): boolean => {
    const container = containerRef.current;
    if (!container) return false;
    const keys = itemKeysRef.current;
    const indices = renderedIndicesRef.current;
    const map = measuredHeightsRef.current;
    if (map.size > keys.length + 64) {
      const live = new Set(keys);
      for (const key of map.keys()) {
        if (!live.has(key)) map.delete(key);
      }
    }
    const rowElements = Array.from(container.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        !child.classList.contains("pf-window-spacer"),
    );
    const count = Math.min(rowElements.length, indices.length);
    const hadMeasurements = map.size > 0;
    let changed = false;
    let firstMeasured: number | null = null;
    for (let i = 0; i < count; i++) {
      const idx = indices[i]!;
      const key = keys[idx];
      if (key === undefined) continue;
      const measured = rowElements[i]!.getBoundingClientRect().height;
      if (measured >= 16 && measured <= 240) {
        if (firstMeasured === null) firstMeasured = measured;
        if (map.get(key) !== measured) {
          map.set(key, measured);
          changed = true;
        }
      }
    }
    if (!hadMeasurements && firstMeasured !== null) {
      rowHeightRef.current = firstMeasured;
    }
    return changed;
  };

  useLayoutEffect(() => {
    if (measureRenderedRows()) {
      recomputeRef.current?.();
    }
  }, [renderedSignature]);

  useLayoutEffect(() => {
    if (!shouldWindow || !scrollElement) {
      recomputeRef.current = null;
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
      measureRenderedRows();
      const viewportRect = scrollElement.getBoundingClientRect();
      const listRect = container.getBoundingClientRect();
      const map = measuredHeightsRef.current;
      const keys = itemKeysRef.current;
      const itemHeights =
        map.size > 0
          ? keys.map((key) => map.get(key))
          : undefined;
      const next = computeWindowRange({
        total: items.length,
        rowHeight: rowHeightRef.current,
        itemHeights,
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

    recomputeRef.current = recompute;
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

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      resizeObserver = new ResizeObserver(schedule);
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      recomputeRef.current = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      scrollElement.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      resizeObserver?.disconnect();
    };
  }, [group, items.length, pinnedKey, scrollElement, shouldWindow]);

  if (!shouldWindow || !range.windowed) {
    return (
      <div ref={containerRef} className="pf-window-rows">
        {items.map((item, index) => renderItem(item, index))}
      </div>
    );
  }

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
