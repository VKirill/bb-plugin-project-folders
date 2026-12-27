import { useCallback, useEffect, useRef, useState } from "react";
import type { DropRow } from "../models/tree-order";

const EDGE = 32;
const STEP = 10;
const DRAG_THRESHOLD = 5;

export function hitRow(x: number, y: number): DropRow | null {
  const hit = document.elementFromPoint?.(x, y);
  if (!hit) return null;
  const row = hit.closest<HTMLElement>(
    "[data-pf-drop-key], [data-pf-thread-id]",
  );
  if (!row) {
    const key = hit.closest<HTMLElement>("[data-pf-chat-container]")?.dataset
      .pfChatContainer;
    if (
      !key ||
      hit.closest(
        'button:not(.pf-show-more), a, input, textarea, select, [role="button"]:not(.pf-show-more), [role="menu"], [role="menuitem"], [contenteditable="true"]',
      )
    )
      return null;
    return { key, thread: false, fraction: 0.5 };
  }
  const key = row.dataset.pfThreadId ?? row.dataset.pfDropKey;
  if (!key) return null;
  const { top, height } = row.getBoundingClientRect();
  return {
    key,
    fraction: height ? (y - top) / height : 0.5,
    thread: row.dataset.pfThreadId !== undefined,
  };
}

export interface DragPoint {
  x: number;
  y: number;
  outsideSidebar: boolean;
}

interface Options<Source, Drag> {
  disabled: boolean;
  scrollElement?: HTMLElement | null;
  resolve: (source: Source, point: DragPoint) => Drag;
  onDrop: (drag: Drag) => void;
}

export function useDragGesture<Source, Drag>(options: Options<Source, Drag>) {
  const [activeDrag, setActiveDrag] = useState<Drag | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const teardown = useRef<(() => void) | null>(null);
  const suppress = useRef(false);
  const shouldSuppressClick = useCallback(() => suppress.current, []);
  useEffect(() => () => teardown.current?.(), []);

  const begin = useCallback(
    (event: React.PointerEvent<HTMLElement>, source: Source) => {
      if (
        latest.current.disabled ||
        event.button !== 0 ||
        event.pointerType === "touch" ||
        event.shiftKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return;
      teardown.current?.();
      const { clientX: startX, clientY: startY, pointerId } = event;
      let started = false;
      let frame: number | null = null;
      const stopScrolling = () => {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
      };
      const point = (x: number, y: number, bounds?: DOMRect): DragPoint => ({
        x,
        y,
        outsideSidebar: Boolean(
          bounds &&
          bounds.width > 0 &&
          bounds.height > 0 &&
          (x < bounds.left ||
            x > bounds.right ||
            y < bounds.top ||
            y > bounds.bottom),
        ),
      });
      const update = (x: number, y: number) => {
        stopScrolling();
        const { scrollElement, resolve } = latest.current;
        const bounds = scrollElement?.getBoundingClientRect();
        const at = point(x, y, bounds);
        setActiveDrag(resolve(source, at));
        if (at.outsideSidebar || !scrollElement || !bounds?.height) return;
        const dy =
          y - bounds.top < EDGE ? -STEP : bounds.bottom - y < EDGE ? STEP : 0;
        if (dy) {
          frame = requestAnimationFrame(() => {
            frame = null;
            const before = scrollElement.scrollTop;
            scrollElement.scrollTop += dy;
            if (before !== scrollElement.scrollTop) update(x, y);
          });
        }
      };
      const matches = (e: PointerEvent) =>
        e.pointerId === undefined ||
        pointerId === undefined ||
        e.pointerId === pointerId;
      const crossedThreshold = (e: PointerEvent) =>
        Math.hypot(e.clientX - startX, e.clientY - startY) >= DRAG_THRESHOLD;
      const move = (e: PointerEvent) => {
        if (!matches(e)) return;
        if (!started) {
          if (!crossedThreshold(e)) return;
          started = true;
          document.body.classList.add("pf-place-dragging");
        }
        update(e.clientX, e.clientY);
      };
      const cleanup = () => {
        stopScrolling();
        if (started) document.body.classList.remove("pf-place-dragging");
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("pointercancel", cancel, true);
        window.removeEventListener("blur", finish);
        window.removeEventListener("keydown", keydown);
        teardown.current = null;
      };
      const finish = () => {
        cleanup();
        setActiveDrag(null);
        if (started) {
          suppress.current = true;
          window.setTimeout(() => {
            suppress.current = false;
          }, 0);
        }
      };
      const up = (e: PointerEvent) => {
        if (!matches(e)) return;
        started ||= crossedThreshold(e);
        const { disabled, scrollElement, resolve, onDrop } = latest.current;
        const drag =
          started && !disabled
            ? resolve(
                source,
                point(
                  e.clientX,
                  e.clientY,
                  scrollElement?.getBoundingClientRect(),
                ),
              )
            : null;
        finish();
        if (drag) onDrop(drag);
      };
      const cancel = (e: PointerEvent) => {
        if (matches(e)) finish();
      };
      const keydown = (e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        if (started) e.preventDefault();
        finish();
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", up, true);
      window.addEventListener("pointercancel", cancel, true);
      window.addEventListener("blur", finish);
      window.addEventListener("keydown", keydown);
      teardown.current = cleanup;
    },
    [],
  );

  return {
    activeDrag,
    isDragging: Boolean(activeDrag),
    begin,
    shouldSuppressClick,
  };
}
