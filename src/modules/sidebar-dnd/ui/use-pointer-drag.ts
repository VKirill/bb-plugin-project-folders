import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { t } from "../../../../i18n";
import {
  dropReasonText,
  isWrongRoot,
  type DropRuleContext,
} from "../models/drop-rules";
import {
  planChatDrop,
  type ChatDestination,
  type ChatDrop,
  type ChatTarget,
} from "../models/tree-order";
import { hitRow, useDragGesture, type DragPoint } from "./use-drag-gesture";

export type { DropTargetEntry } from "../models/tree-order";

export interface ActivePointerDrag extends DragPoint {
  threads: readonly PluginSidebarThread[];
  destination?: ChatDestination;
  refusal: string | null;
  insertion: ChatDrop | null;
}

export interface UsePointerDragOptions {
  scrollElement: HTMLElement | null | undefined;
  disabled: boolean;
  context: DropRuleContext;
  getDropTarget: (key: string) => ChatDestination | undefined;
  chatTargets: ReadonlyMap<string, ChatTarget>;
  onReject: (reason: string) => void;
  onDrop: (
    threads: readonly PluginSidebarThread[],
    destination: ChatDestination | undefined,
    insertion: ChatDrop | null,
  ) => void;
}

export function usePointerDrag(options: UsePointerDragOptions) {
  const { getDropTarget, context, onDrop, chatTargets, onReject } = options;
  const { begin, ...state } = useDragGesture<
    readonly PluginSidebarThread[],
    ActivePointerDrag
  >({
    ...options,
    resolve(threads, point) {
      const row = point.outsideSidebar ? null : hitRow(point.x, point.y);
      const empty = { ...point, threads, insertion: null, refusal: null };
      if (!row) return empty;
      const hovered = row.thread ? chatTargets.get(row.key) : undefined;
      const destination = row.thread ? hovered?.entry : getDropTarget(row.key);
      if (
        destination &&
        "folder" in destination &&
        threads.some((chat) =>
          isWrongRoot(chat, destination.folder, destination.root, context),
        )
      ) {
        return {
          ...empty,
          destination,
          refusal: dropReasonText("wrong-device"),
        };
      }
      if (!hovered) return { ...empty, destination };
      if (threads.some((chat) => chat.id === row.key)) return empty;
      const insertion = planChatDrop(threads, row, chatTargets, context);
      if (insertion) return { ...empty, destination, insertion };
      const sources = threads.map((chat) => chatTargets.get(chat.id));
      if (
        destination &&
        sources.some((s) => s && s.styleKey !== hovered.styleKey)
      )
        return { ...empty, destination };
      if (sources.some((s) => s?.siblings !== hovered.siblings))
        return {
          ...empty,
          refusal: t(
            "Переставлять можно только соседние чаты с одинаковым статусом закрепления.",
          ),
        };
      return empty;
    },
    onDrop({ threads, insertion, destination, refusal }) {
      if (refusal) onReject(refusal);
      else if (insertion || destination)
        onDrop(threads, destination, insertion);
    },
  });
  return {
    ...state,
    onPointerDown(
      event: React.PointerEvent<HTMLElement>,
      threads: readonly PluginSidebarThread[],
    ) {
      if (
        !threads.length ||
        (event.target instanceof Element &&
          event.target.closest(
            'button, input, textarea, select, [role="menu"], [role="menuitem"]',
          ))
      )
        return;
      begin(event, threads);
    },
  };
}
