import { useCallback, useEffect, useRef, useState } from "react";
import type { PluginComposerApi } from "@get-bb/plugin-sdk/app";
import type { Folder } from "../../../../server";
import { pfDebug } from "../../../shared/ui/debug-log";
import { findComposerAtPoint } from "../../sidebar-actions";

const DRAG_THRESHOLD_PX = 5;
const COMPOSER_DROP_ACTIVE_CLASS = "pf-composer-drop-active";
const BODY_DRAGGING_CLASS = "pf-place-dragging";

export interface DraggablePlaceItem {
  readonly folder: Folder;
  readonly root: boolean;
  readonly group: boolean;
  readonly label: string;
}

export interface ActivePlaceDrag {
  readonly item: DraggablePlaceItem;
  readonly x: number;
  readonly y: number;
  readonly overComposer: boolean;
}

export interface UsePlaceDragOptions {
  readonly disabled: boolean;
  readonly fallbackComposer?: PluginComposerApi | null;
  readonly onDropComposer: (
    item: DraggablePlaceItem,
    composer: PluginComposerApi,
  ) => void;
}

function isAuxiliaryControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button:not(.pf-label), a, input, textarea, select, [role="menu"], [role="menuitem"]',
    ),
  );
}

export function usePlaceDrag({
  disabled,
  fallbackComposer,
  onDropComposer,
}: UsePlaceDragOptions) {
  const [activeDrag, setActiveDrag] = useState<ActivePlaceDrag | null>(null);
  const suppressClickRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const latestRef = useRef({ disabled, fallbackComposer, onDropComposer });
  latestRef.current = { disabled, fallbackComposer, onDropComposer };

  useEffect(() => () => cleanupRef.current?.(), []);

  const shouldSuppressClick = useCallback(() => suppressClickRef.current, []);

  const onPointerDown = useCallback(
    (
      event: React.PointerEvent<HTMLElement>,
      item: DraggablePlaceItem,
    ) => {
      if (latestRef.current.disabled) return;
      if (event.button !== 0 || event.pointerType === "touch") return;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (isAuxiliaryControl(event.target)) return;

      cleanupRef.current?.();

      const startX = event.clientX;
      const startY = event.clientY;
      const pointerId = event.pointerId;
      let started = false;
      let highlightedShell: HTMLElement | null = null;

      const setHighlight = (next: HTMLElement | null) => {
        if (highlightedShell === next) return;
        highlightedShell?.classList.remove(COMPOSER_DROP_ACTIVE_CLASS);
        highlightedShell = next;
        highlightedShell?.classList.add(COMPOSER_DROP_ACTIVE_CLASS);
      };

      const cleanup = () => {
        setHighlight(null);
        document.body.classList.remove(BODY_DRAGGING_CLASS);
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleCancel);
        window.removeEventListener("keydown", handleKeyDown);
        cleanupRef.current = null;
      };

      const finish = (armClickSuppression: boolean) => {
        cleanup();
        setActiveDrag(null);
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
          document.body.classList.add(BODY_DRAGGING_CLASS);
          pfDebug("place-dnd", "start", {
            kind: item.root ? "project" : item.group ? "group" : "section",
            id: item.root ? item.folder.projectId : item.folder.id,
          });
        }

        const hit = findComposerAtPoint(
          x,
          y,
          latestRef.current.fallbackComposer,
        );
        setHighlight(hit?.shell ?? null);
        setActiveDrag({
          item,
          x,
          y,
          overComposer: Boolean(hit),
        });
      };

      const handleUp = (upEvent: PointerEvent) => {
        if (
          pointerId !== undefined &&
          upEvent.pointerId !== undefined &&
          upEvent.pointerId !== pointerId
        ) {
          return;
        }
        const hit = started
          ? findComposerAtPoint(
              upEvent.clientX,
              upEvent.clientY,
              latestRef.current.fallbackComposer,
            )
          : null;
        const wasStarted = started;
        finish(wasStarted);

        if (!wasStarted) return;
        if (hit) {
          pfDebug("place-dnd", "drop", {
            kind: item.root ? "project" : item.group ? "group" : "section",
            composerKey: hit.composer.key,
          });
          latestRef.current.onDropComposer(item, hit.composer);
        } else {
          pfDebug("place-dnd", "cancel", { reason: "outside-composer" });
        }
      };

      const handleCancel = () => {
        const wasStarted = started;
        if (wasStarted) {
          pfDebug("place-dnd", "cancel", { reason: "cancel" });
        }
        finish(wasStarted);
      };

      const handleKeyDown = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== "Escape") return;
        const wasStarted = started;
        if (wasStarted) {
          keyEvent.preventDefault();
          pfDebug("place-dnd", "cancel", { reason: "escape" });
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
