import { useSyncExternalStore } from "react";
import { pfDebug } from "../../../shared/ui/debug-log";
import {
  EMPTY_SELECTION,
  applyClick,
  clearSelection,
  orderedSelection,
  pruneSelection,
  type SelectionClickModifiers,
  type SelectionState,
} from "../models/selection";

export interface SelectionStore {
  getState(): SelectionState;
  subscribe(listener: () => void): () => void;
  click(
    id: string,
    modifiers: SelectionClickModifiers,
    visibleOrder: readonly string[],
  ): SelectionState;
  prune(visibleIds: ReadonlySet<string>): void;
  clear(): void;
  isSelected(id: string): boolean;
  ordered(visibleOrder: readonly string[]): string[];
}

export function createSelectionStore(): SelectionStore {
  let state: SelectionState = EMPTY_SELECTION;
  const listeners = new Set<() => void>();

  const setState = (next: SelectionState) => {
    if (next === state) return;
    const sameIds =
      next.ids.length === state.ids.length &&
      next.ids.every((id, index) => id === state.ids[index]);
    if (sameIds && next.anchor === state.anchor) return;
    state = next;
    pfDebug("selection", "change", {
      size: state.ids.length,
      anchor: state.anchor,
    });
    for (const listener of listeners) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    click(id, modifiers, visibleOrder) {
      const next = applyClick(state, id, modifiers, visibleOrder);
      setState(next);
      return state;
    },
    prune(visibleIds) {
      setState(pruneSelection(state, visibleIds));
    },
    clear() {
      setState(clearSelection());
    },
    isSelected(id) {
      return state.ids.includes(id);
    },
    ordered(visibleOrder) {
      return orderedSelection(state, visibleOrder);
    },
  };
}

export function useSelectionState(store: SelectionStore): SelectionState {
  return useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );
}
