import { useLayoutEffect } from "react";
import type { PluginComposerApi } from "@get-bb/plugin-sdk/app";
import { findComposerAtPoint } from "../../sidebar-actions";
import type {
  DraggablePlaceItem,
  DropRow,
  PlaceDrop,
  PlaceSource,
} from "../models/tree-order";
import { hitRow, useDragGesture, type DragPoint } from "./use-drag-gesture";

export type { DraggablePlaceItem } from "../models/tree-order";

export interface ActivePlaceDrag extends DragPoint {
  item: PlaceSource;
  composerHit: ReturnType<typeof findComposerAtPoint>;
  placement: PlaceDrop | null;
}

export interface UsePlaceDragOptions {
  disabled: boolean;
  scrollElement?: HTMLElement | null;
  fallbackComposer?: PluginComposerApi | null;
  onDropComposer: (
    item: DraggablePlaceItem,
    composer: PluginComposerApi,
  ) => void;
  resolveTree?: (source: PlaceSource, row: DropRow) => PlaceDrop | null;
  onDropTree?: (drop: PlaceDrop) => void;
}

export function usePlaceDrag(options: UsePlaceDragOptions) {
  const { begin, ...state } = useDragGesture<PlaceSource, ActivePlaceDrag>({
    ...options,
    resolve(item, point) {
      const { x, y, outsideSidebar } = point;
      const row = !outsideSidebar && options.resolveTree ? hitRow(x, y) : null;
      const placement = row ? (options.resolveTree?.(item, row) ?? null) : null;
      const composerHit =
        !row && "folder" in item
          ? findComposerAtPoint(x, y, options.fallbackComposer)
          : null;
      return { item, ...point, placement, composerHit };
    },
    onDrop({ item, composerHit, placement }) {
      if (placement) options.onDropTree?.(placement);
      else if (composerHit && "folder" in item)
        options.onDropComposer(item, composerHit.composer);
    },
  });
  const shell = state.activeDrag?.composerHit?.shell;
  useLayoutEffect(() => {
    if (!shell) return;
    shell.classList.add("pf-composer-drop-active");
    return () => shell.classList.remove("pf-composer-drop-active");
  }, [shell]);
  return {
    ...state,
    onPointerDown(event: React.PointerEvent<HTMLElement>, item: PlaceSource) {
      if (
        event.target instanceof Element &&
        event.target.closest(
          'button:not(.pf-label), a, input, textarea, select, [role="menu"], [role="menuitem"]',
        )
      )
        return;
      begin(event, item);
    },
  };
}
