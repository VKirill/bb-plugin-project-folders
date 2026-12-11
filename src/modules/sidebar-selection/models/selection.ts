export interface SelectionState {
  readonly ids: readonly string[];
  readonly anchor: string | null;
}

export const EMPTY_SELECTION: SelectionState = Object.freeze({
  ids: Object.freeze([]),
  anchor: null,
});

export interface SelectionClickModifiers {
  shift: boolean;
  mod: boolean;
  activeThreadId?: string | null;
}

/**
 * Pure selection reducer matching BB's native multi-select keyboard model:
 * - plain click: clears selection
 * - Cmd/Ctrl + click (without Shift): keeps selection untouched (opens split)
 * - Shift + click: selects visible range from anchor (or active thread) to id
 * - Shift + Cmd/Ctrl + click: toggles id and moves anchor to id
 */
export function applyClick(
  state: SelectionState,
  id: string,
  modifiers: SelectionClickModifiers,
  visibleOrder: readonly string[],
): SelectionState {
  const { shift, mod, activeThreadId = null } = modifiers;

  if (!shift) {
    if (mod) return state;
    return state.ids.length === 0 && state.anchor === null
      ? state
      : EMPTY_SELECTION;
  }

  if (mod) {
    const selected = new Set(state.ids);
    if (selected.has(id)) {
      selected.delete(id);
    } else {
      selected.add(id);
    }
    if (selected.size === 0) return EMPTY_SELECTION;
    const ordered = orderByVisible(selected, visibleOrder);
    return { ids: ordered, anchor: id };
  }

  // Shift + click (range)
  const visibleSet = new Set(visibleOrder);
  const effectiveAnchor =
    state.anchor && visibleSet.has(state.anchor)
      ? state.anchor
      : activeThreadId && visibleSet.has(activeThreadId)
        ? activeThreadId
        : id;

  const anchorIndex = visibleOrder.indexOf(effectiveAnchor);
  const targetIndex = visibleOrder.indexOf(id);
  if (anchorIndex === -1 || targetIndex === -1) {
    return { ids: [id], anchor: id };
  }

  const from = Math.min(anchorIndex, targetIndex);
  const to = Math.max(anchorIndex, targetIndex);
  return {
    ids: visibleOrder.slice(from, to + 1),
    anchor: effectiveAnchor,
  };
}

export function clearSelection(): SelectionState {
  return EMPTY_SELECTION;
}

export function pruneSelection(
  state: SelectionState,
  visibleIds: ReadonlySet<string>,
): SelectionState {
  if (state.ids.length === 0 && state.anchor === null) return state;
  const remaining = state.ids.filter((id) => visibleIds.has(id));
  const nextAnchor =
    state.anchor && visibleIds.has(state.anchor)
      ? state.anchor
      : (remaining[0] ?? null);
  if (
    remaining.length === state.ids.length &&
    nextAnchor === state.anchor
  ) {
    return state;
  }
  if (remaining.length === 0) return EMPTY_SELECTION;
  return { ids: remaining, anchor: nextAnchor };
}

export function orderedSelection(
  state: SelectionState,
  visibleOrder: readonly string[],
): string[] {
  if (state.ids.length === 0) return [];
  return orderByVisible(new Set(state.ids), visibleOrder);
}

function orderByVisible(
  selected: ReadonlySet<string>,
  visibleOrder: readonly string[],
): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const id of visibleOrder) {
    if (selected.has(id) && !seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  for (const id of selected) {
    if (!seen.has(id)) {
      ordered.push(id);
    }
  }
  return ordered;
}
