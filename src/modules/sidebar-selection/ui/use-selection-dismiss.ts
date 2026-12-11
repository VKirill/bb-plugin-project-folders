import { useEffect } from "react";
import type { SelectionStore } from "./selection-store";

const INTERACTIVE_OVERLAY_SELECTOR =
  '[role="menu"], [role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]';

function isEditableOrOverlayTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      `input, textarea, select, [contenteditable="true"], ${INTERACTIVE_OVERLAY_SELECTOR}`,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Clears multi-selection on Escape (outside menus/dialogs/rename inputs)
 * and on pointerdown outside any `[data-pf-selected]` row within the sidebar.
 */
export function useSelectionDismiss(
  store: SelectionStore,
  scrollElement: HTMLElement | null | undefined,
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (store.getState().ids.length === 0) return;
      if (
        isEditableOrOverlayTarget(event.target) ||
        isEditableOrOverlayTarget(document.activeElement)
      ) {
        return;
      }
      store.clear();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (store.getState().ids.length === 0) return;
      if (
        event.button === 2 ||
        event.shiftKey ||
        event.metaKey ||
        event.ctrlKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-pf-selected]")) return;
      if (target.closest(INTERACTIVE_OVERLAY_SELECTOR)) return;
      if (scrollElement && !scrollElement.contains(target)) return;
      store.clear();
    };

    document.addEventListener("keydown", onKeyDown);
    const pointerRoot: Document | HTMLElement = scrollElement ?? document;
    pointerRoot.addEventListener(
      "pointerdown",
      onPointerDown as EventListener,
    );

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      pointerRoot.removeEventListener(
        "pointerdown",
        onPointerDown as EventListener,
      );
    };
  }, [store, scrollElement]);
}
