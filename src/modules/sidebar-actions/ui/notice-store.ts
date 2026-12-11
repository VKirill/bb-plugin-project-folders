import { useSyncExternalStore } from "react";

export interface SidebarNoticeEntry {
  readonly id: number;
  readonly text: string;
}

const DEFAULT_AUTO_HIDE_MS = 3000;

let current: SidebarNoticeEntry | null = null;
let nextId = 1;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function clearTimer() {
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

export function showSidebarNotice(
  text: string,
  durationMs = DEFAULT_AUTO_HIDE_MS,
): void {
  clearTimer();
  const trimmed = text.trim();
  if (!trimmed) {
    clearSidebarNotice();
    return;
  }
  const id = nextId++;
  current = { id, text: trimmed };
  emit();
  if (durationMs > 0) {
    hideTimer = setTimeout(() => {
      hideTimer = null;
      if (current?.id === id) {
        current = null;
        emit();
      }
    }, durationMs);
  }
}

export function clearSidebarNotice(): void {
  clearTimer();
  if (current === null) return;
  current = null;
  emit();
}

function getSnapshot(): SidebarNoticeEntry | null {
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSidebarNotice(): SidebarNoticeEntry | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
