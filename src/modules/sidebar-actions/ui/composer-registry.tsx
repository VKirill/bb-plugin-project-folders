import { useEffect, useRef } from "react";
import { useComposer, type PluginComposerApi } from "@get-bb/plugin-sdk/app";

const COMPOSER_SHELL_SELECTOR = "[data-promptbox-shell], [data-app-composer]";

interface RegisteredComposer {
  composer: PluginComposerApi;
  shell: HTMLElement;
  focusedAt: number;
}

const registry = new Set<RegisteredComposer>();
let focusCounter = 0;

function findComposerShell(anchor: HTMLElement | null): HTMLElement | null {
  if (!anchor) return null;
  return anchor.closest<HTMLElement>(COMPOSER_SHELL_SELECTOR);
}

function pruneDisconnected(): void {
  for (const entry of registry) {
    if (!entry.shell.isConnected) {
      registry.delete(entry);
    }
  }
}

export function registerComposerTarget(
  composer: PluginComposerApi,
  shell: HTMLElement,
): () => void {
  const entry: RegisteredComposer = {
    composer,
    shell,
    focusedAt: ++focusCounter,
  };
  registry.add(entry);
  const onFocusIn = () => {
    entry.focusedAt = ++focusCounter;
  };
  shell.addEventListener("focusin", onFocusIn);
  return () => {
    shell.removeEventListener("focusin", onFocusIn);
    registry.delete(entry);
  };
}

/**
 * Bare composer banner using BB's stable `useComposer()` API so every open
 * thread and new-thread composer (including split panes) can receive dropped
 * section/group/project mentions.
 */
export function ComposerDropAnchor() {
  const composer = useComposer();
  const anchorRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let unregister: (() => void) | null = null;
    const bind = () => {
      const shell = findComposerShell(anchorRef.current);
      if (!shell) return false;
      unregister?.();
      unregister = registerComposerTarget(composer, shell);
      return true;
    };
    if (!bind()) {
      const frame = requestAnimationFrame(() => {
        bind();
      });
      return () => {
        cancelAnimationFrame(frame);
        unregister?.();
      };
    }
    return () => {
      unregister?.();
    };
  }, [composer]);

  return <span ref={anchorRef} hidden aria-hidden="true" />;
}

export interface ComposerDropHit {
  readonly composer: PluginComposerApi;
  readonly shell: HTMLElement;
}

function hitElementsAtPoint(x: number, y: number): Element[] {
  if (typeof document.elementsFromPoint === "function") {
    return document.elementsFromPoint(x, y);
  }
  if (typeof document.elementFromPoint === "function") {
    const hit = document.elementFromPoint(x, y);
    return hit ? [hit] : [];
  }
  return [];
}

/**
 * Finds the open BB composer under screen coordinates `(x, y)`. Prefers the
 * exact composer registered for that DOM shell (so dropping onto an unfocused
 * split pane inserts into that pane), and falls back to `fallbackComposer` when
 * the pointer hits a `[data-promptbox-shell]` without a registered anchor.
 */
export function findComposerAtPoint(
  x: number,
  y: number,
  fallbackComposer?: PluginComposerApi | null,
): ComposerDropHit | null {
  pruneDisconnected();
  const hits = hitElementsAtPoint(x, y);
  for (const hit of hits) {
    for (const entry of registry) {
      if (entry.shell === hit || entry.shell.contains(hit)) {
        return { composer: entry.composer, shell: entry.shell };
      }
    }
    if (fallbackComposer && hit instanceof Element) {
      const shell = hit.closest<HTMLElement>(COMPOSER_SHELL_SELECTOR);
      if (shell && shell.isConnected) {
        return { composer: fallbackComposer, shell };
      }
    }
  }
  return null;
}

/**
 * Picks the best open composer for an explicit "Insert into current chat" menu
 * action: explicit handle -> currently focused composer -> most recently
 * focused mounted composer.
 */
export function pickActiveComposer(
  explicit?: PluginComposerApi | null,
): PluginComposerApi | null {
  if (explicit) return explicit;
  pruneDisconnected();
  const active =
    typeof document !== "undefined" ? document.activeElement : null;
  if (active instanceof Node) {
    for (const entry of registry) {
      if (entry.shell.contains(active)) return entry.composer;
    }
  }
  let best: RegisteredComposer | null = null;
  for (const entry of registry) {
    if (!best || entry.focusedAt > best.focusedAt) {
      best = entry;
    }
  }
  return best?.composer ?? null;
}

export function _resetComposerRegistryForTests(): void {
  registry.clear();
  focusCounter = 0;
}
