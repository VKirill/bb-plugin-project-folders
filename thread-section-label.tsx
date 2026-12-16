import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  experimental_useSidebarThreads,
  useRpc,
  useRealtime,
  type ExperimentalThreadHeaderRowProps,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "./server";
import type { Folder } from "./src/modules/tree-data/contract";
import { useLiveTreeSnapshot } from "./src/modules/tree-data/ui/snapshot-cache";
import { hasRuntimeMember } from "./src/shared/ui/runtime";

type SectionLabel = {
  label: string;
  compactLabel: string;
  path: string;
  projectName: string;
};

function paintedText(section: SectionLabel, compact: boolean): string {
  return compact ? section.compactLabel : section.label;
}

function resolveSectionFromTree(
  envId: string | null | undefined,
  folders: readonly Folder[],
  roots: readonly Folder[],
  bindings: Readonly<Record<string, string>>,
  projectNameLookup: ReadonlyMap<string, string>,
): SectionLabel | null {
  if (!envId) return null;
  const folderId = bindings[envId];
  if (!folderId) return null;
  const byId = new Map<string, Folder>(folders.map((f) => [f.id, f]));
  const leaf = byId.get(folderId);
  if (!leaf) return null;
  const projectName =
    projectNameLookup.get(leaf.projectId) ??
    roots.find((r) => r.projectId === leaf.projectId)?.name;
  if (!projectName) return null;
  const names: string[] = [];
  let current: Folder | undefined = leaf;
  const visited = new Set<string>();
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    names.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return {
    label: [projectName, ...names].join(" / "),
    compactLabel: names[names.length - 1] ?? projectName,
    path: leaf.path,
    projectName,
  };
}

// Per-pane ownership keeps split conversations independent. Only the existing
// project label is decorated; no extra control or workspace mutation is added.
export function ThreadSectionLabel({
  threadId,
  environment,
}: ExperimentalThreadHeaderRowProps) {
  const marker = useRef<HTMLSpanElement>(null);
  const rpc = useRpc<typeof rpcContract>();
  const liveTree = useLiveTreeSnapshot();
  const sidebar = hasRuntimeMember("experimental_useSidebarThreads")
    ? experimental_useSidebarThreads()
    : null;

  const cachedSection = useMemo(() => {
    if (!liveTree) return null;
    const envId =
      environment?.id ??
      sidebar?.threads.find((t) => t.id === threadId)?.environment?.id ??
      null;
    if (!envId) return null;
    const projectNames = new Map<string, string>(
      (sidebar?.projects ?? []).map((p) => [p.id, p.name]),
    );
    return resolveSectionFromTree(
      envId,
      liveTree.folders,
      liveTree.roots,
      liveTree.bindings,
      projectNames,
    );
  }, [liveTree, environment?.id, sidebar?.threads, sidebar?.projects, threadId]);

  const [rpcSection, setRpcSection] = useState<SectionLabel | null>(null);
  const requestVersion = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * A chat handed off to a new thread exists before its workspace does, so the
   * first answer is "not yet" and the chip would sit on the bare project name
   * forever. Ask again a few times, backing off, until the workspace is there.
   */
  const refresh = useCallback(
    (attempt = 0) => {
      const version = ++requestVersion.current;
      if (timer.current) clearTimeout(timer.current);
      rpc.call("thread_section", { threadId }).then(
        (value) => {
          if (version !== requestVersion.current) return;
          setRpcSection(value.section);
          if (value.pending && attempt < 5)
            timer.current = setTimeout(
              () => refresh(attempt + 1),
              Math.min(1000 * 2 ** attempt, 8000),
            );
        },
        () => {
          if (version === requestVersion.current) setRpcSection(null);
        },
      );
      return () => {
        ++requestVersion.current;
        if (timer.current) clearTimeout(timer.current);
      };
    },
    [rpc, threadId],
  );
  // Skip the per-thread RPC whenever the already-loaded shared tree knows this thread's section.
  useEffect(() => {
    if (cachedSection) {
      ++requestVersion.current;
      if (timer.current) clearTimeout(timer.current);
      return;
    }
    return refresh();
  }, [cachedSection, refresh]);
  useRealtime("changed", () => {
    if (!cachedSection) refresh();
  });
  const section = cachedSection ?? rpcSection;

  useEffect(() => {
    if (!section) return;
    const pane = marker.current?.closest<HTMLElement>(
      "[data-conversation-collapsed], [data-split-pane-id]",
    );
    if (!pane) return;
    const originals = new Map<HTMLElement, string>();
    const chipOriginals = new Map<HTMLElement, string | null>();
    const paint = () => {
      for (const display of Array.from(
        pane.querySelectorAll<HTMLElement>("[data-option-display]"),
      )) {
        const full = display.querySelector<HTMLElement>(
          "[data-promptbox-full-label]",
        );
        if (
          !full ||
          (full.textContent !== section.projectName &&
            full.textContent !== section.label &&
            !originals.has(full))
        )
          continue;
        if (!chipOriginals.has(display))
          chipOriginals.set(
            display,
            display.getAttribute("data-pf-section-chip"),
          );
        display.setAttribute("data-pf-section-chip", "");
        display.title = section.label;
        for (const label of Array.from(
          display.querySelectorAll<HTMLElement>(
            "[data-promptbox-full-label], [data-promptbox-compact-label]",
          ),
        )) {
          const compact = label.hasAttribute("data-promptbox-compact-label");
          const next = paintedText(section, compact);
          if (!originals.has(label))
            originals.set(label, label.textContent ?? "");
          if (label.textContent !== next) label.textContent = next;
        }
      }
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(pane, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      for (const [label, original] of originals) {
        const painted =
          label.textContent === section.label ||
          label.textContent === section.compactLabel;
        if (painted) label.textContent = original;
      }
      for (const [chip, original] of chipOriginals) {
        if (original === null) chip.removeAttribute("data-pf-section-chip");
        else chip.setAttribute("data-pf-section-chip", original);
        if (chip.title === section.label) chip.removeAttribute("title");
      }
    };
  }, [section]);
  return <span ref={marker} hidden aria-hidden="true" />;
}
