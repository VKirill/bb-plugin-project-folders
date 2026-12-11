import { useCallback, useEffect, useRef, useState } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { Folder } from "../../../../server";
import { pfDebug } from "../../../shared/ui/debug-log";
import {
  evaluateDrop,
  type DropEvaluation,
  type DropRuleContext,
} from "../models/drop-rules";

const DRAG_THRESHOLD_PX = 4;
const AUTOSCROLL_EDGE_PX = 32;
const AUTOSCROLL_STEP_PX = 10;

export interface DropTargetEntry {
  readonly key: string;
  readonly folder: Folder;
  readonly root: boolean;
}

export interface ActivePointerDrag {
  readonly threads: readonly PluginSidebarThread[];
  readonly x: number;
  readonly y: number;
  readonly dropKey: string | null;
  readonly evaluation: DropEvaluation | null;
  readonly outsideSidebar: boolean;
}

export interface UsePointerDragOptions {
  scrollElement: HTMLElement | null | undefined;
  disabled: boolean;
  context: DropRuleContext;
  getDropTarget: (key: string) => DropTargetEntry | undefined;
  onDrop: (
    threads: readonly PluginSidebarThread[],
    target: DropTargetEntry,
    evaluation: DropEvaluation,
  ) => void;
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, input, textarea, select, [role="menu"], [role="menuitem"]',
    ),
  );
}

function isOutsideElement(
  element: HTMLElement | null | undefined,
  x: number,
  y: number,
): boolean {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  // jsdom / unmeasured containers report an empty rect; never treat that as outside.
  if (rect.width <= 0 || rect.height <= 0) return false;
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

function hitDropKey(x: number, y: number): string | null {
  if (typeof document.elementFromPoint !== "function") return null;
  const hit = document.elementFromPoint(x, y);
  if (!(hit instanceof Element)) return null;
  const row = hit.closest("[data-pf-drop-key]");
  return row?.getAttribute("data-pf-drop-key") ?? null;
}

export function usePointerDrag({
  scrollElement,
  disabled,
  context,
  getDropTarget,
  onDrop,
}: UsePointerDragOptions) {
  const [activeDrag, setActiveDrag] = useState<ActivePointerDrag | null>(null);
  const suppressClickRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const latestRef = useRef({
    scrollElement,
    disabled,
    context,
    getDropTarget,
    onDrop,
  });
  latestRef.current = {
    scrollElement,
    disabled,
    context,
    getDropTarget,
    onDrop,
  };

  useEffect(() => () => cleanupRef.current?.(), []);

  const shouldSuppressClick = useCallback(() => suppressClickRef.current, []);

  const onPointerDown = useCallback(
    (
      event: React.PointerEvent<HTMLElement>,
      threads: readonly PluginSidebarThread[],
    ) => {
      if (latestRef.current.disabled) return;
      if (event.button !== 0 || event.pointerType === "touch") return;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (threads.length === 0 || isInteractiveControl(event.target)) return;

      // Never call preventDefault or setPointerCapture here: BB's host split
      // drag listens to the same pointer gesture and engages once the pointer
      // leaves the sidebar.
      cleanupRef.current?.();

      const startX = event.clientX;
      const startY = event.clientY;
      const pointerId = event.pointerId;
      let started = false;
      let current: ActivePointerDrag | null = null;
      let rafId: number | null = null;
      let scrollDelta = 0;

      const stopAutoscroll = () => {
        scrollDelta = 0;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      const resolveAt = (x: number, y: number): ActivePointerDrag => {
        const outside = isOutsideElement(
          latestRef.current.scrollElement,
          x,
          y,
        );

        let dropKey: string | null = null;
        let evaluation: DropEvaluation | null = null;
        if (!outside) {
          const hit = hitDropKey(x, y);
          if (hit) {
            const entry = latestRef.current.getDropTarget(hit);
            if (entry) {
              dropKey = hit;
              evaluation = evaluateDrop(
                threads,
                entry.folder,
                entry.root,
                latestRef.current.context,
              );
            }
          }
        }

        return {
          threads,
          x,
          y,
          dropKey,
          evaluation,
          outsideSidebar: outside,
        };
      };

      const tickAutoscroll = () => {
        rafId = null;
        const container = latestRef.current.scrollElement;
        if (!container || scrollDelta === 0) return;
        const before = container.scrollTop;
        container.scrollTop += scrollDelta;
        if (current && container.scrollTop !== before) {
          current = resolveAt(current.x, current.y);
          setActiveDrag(current);
        }
        rafId = requestAnimationFrame(tickAutoscroll);
      };

      const updateAutoscroll = (y: number, outside: boolean) => {
        const container = latestRef.current.scrollElement;
        if (outside || !container) {
          stopAutoscroll();
          return;
        }
        const rect = container.getBoundingClientRect();
        if (rect.height <= 0) {
          stopAutoscroll();
          return;
        }
        if (y - rect.top < AUTOSCROLL_EDGE_PX) {
          scrollDelta = -AUTOSCROLL_STEP_PX;
        } else if (rect.bottom - y < AUTOSCROLL_EDGE_PX) {
          scrollDelta = AUTOSCROLL_STEP_PX;
        } else {
          stopAutoscroll();
          return;
        }
        if (rafId === null) {
          rafId = requestAnimationFrame(tickAutoscroll);
        }
      };

      const cleanup = () => {
        stopAutoscroll();
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleCancel);
        window.removeEventListener("keydown", handleKeyDown);
        cleanupRef.current = null;
      };

      const finish = (armClickSuppression: boolean) => {
        cleanup();
        setActiveDrag(null);
        current = null;
        if (armClickSuppression) {
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 0);
        }
      };

      const handleMove = (moveEvent: PointerEvent) => {
        if (
          pointerId !== undefined &&
          moveEvent.pointerId !== undefined &&
          moveEvent.pointerId !== pointerId
        ) {
          return;
        }
        const x = moveEvent.clientX;
        const y = moveEvent.clientY;
        if (!started) {
          if (Math.hypot(x - startX, y - startY) < DRAG_THRESHOLD_PX) return;
          started = true;
          pfDebug("dnd", "start", { count: threads.length, target: null });
        }

        current = resolveAt(x, y);
        updateAutoscroll(y, current.outsideSidebar);
        setActiveDrag(current);
      };

      const handleUp = (upEvent: PointerEvent) => {
        if (
          pointerId !== undefined &&
          upEvent.pointerId !== undefined &&
          upEvent.pointerId !== pointerId
        ) {
          return;
        }
        const snapshot = started ? resolveAt(upEvent.clientX, upEvent.clientY) : null;
        finish(started);

        if (!snapshot) return;
        if (snapshot.outsideSidebar) {
          pfDebug("dnd", "cancel", {
            count: threads.length,
            target: "outside-sidebar",
          });
          return;
        }
        if (snapshot.dropKey && snapshot.evaluation) {
          const entry = latestRef.current.getDropTarget(snapshot.dropKey);
          if (entry) {
            pfDebug("dnd", "drop", {
              count: threads.length,
              target: snapshot.dropKey,
            });
            latestRef.current.onDrop(threads, entry, snapshot.evaluation);
            return;
          }
        }
        pfDebug("dnd", "cancel", { count: threads.length, target: null });
      };

      const handleCancel = () => {
        const wasStarted = started;
        if (wasStarted) {
          pfDebug("dnd", "cancel", { count: threads.length, target: "cancel" });
        }
        finish(wasStarted);
      };

      const handleKeyDown = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== "Escape") return;
        const wasStarted = started;
        if (wasStarted) {
          keyEvent.preventDefault();
          pfDebug("dnd", "cancel", { count: threads.length, target: "escape" });
        }
        finish(wasStarted);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleCancel);
      window.addEventListener("keydown", handleKeyDown);
      cleanupRef.current = cleanup;
    },
    [],
  );

  return {
    activeDrag,
    isDragging: Boolean(activeDrag),
    onPointerDown,
    shouldSuppressClick,
  };
}
