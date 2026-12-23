import { useEffect, useRef } from "react";
import {
  experimental_usePanelTabs,
  useSdk,
  useRpc,
  type ExperimentalThreadHeaderRowProps,
} from "@get-bb/plugin-sdk/app";
import { usePrefs } from "../../../prefs-store";
import { showPluginError } from "../../shared/ui/notify";
import type { sharedFilesRpc } from "./read";
import { changed, pull, type Tab } from "./sync";

// Only mounted, visible panes participate. No subscriptions or persistent cache.
const panes = new Set<{ project: string; id: string }>();
export function SharedFiles({
  threadId,
  projectId,
}: ExperimentalThreadHeaderRowProps) {
  const { prefs, loaded } = usePrefs();
  return projectId &&
    loaded &&
    prefs.view.sharedFiles &&
    typeof experimental_usePanelTabs === "function" ? (
    <Panel key={threadId} project={projectId} id={threadId} />
  ) : null;
}
function Panel({ project, id }: { project: string; id: string }) {
  const { open, tabs } = experimental_usePanelTabs();
  const { threads } = useSdk();
  const rpc = useRpc<typeof sharedFilesRpc>();
  const state = useRef<{
    keys: string[];
    known: Map<string, Tab>;
    queue: Promise<void>;
  } | null>(null);
  const signature = JSON.stringify(
    tabs
      .filter((t) => t.detail.kind === "file" || t.detail.kind === "plugin")
      .map((t) => t.key),
  );
  useEffect(() => {
    if (!open) return;
    const pane = { project, id };
    panes.add(pane);
    const known = new Map<string, Tab>();
    const active = () => state.current?.known === known;
    state.current = {
      keys: JSON.parse(signature),
      known,
      queue: Promise.resolve()
        .then(async () => {
          if (!active()) return;
          await pull(
            threads,
            project,
            id,
            active,
            known,
            async () =>
              (await rpc.call("project_file_tabs", {
                projectId: project,
                threadId: id,
              })) as Tab[],
          );
          if (!active()) return;
          const missing = state.current!.keys.filter((k) => !known.has(k));
          if (missing.length)
            await changed(threads, project, id, known, missing, []);
        })
        .catch(showPluginError),
    };
    return () => {
      panes.delete(pane);
      state.current = null;
    };
  }, [open, id, project, threads, rpc]);
  useEffect(() => {
    const s = state.current;
    if (!s) return;
    const keys: string[] = JSON.parse(signature);
    const added = keys.filter((k) => !s.keys.includes(k) && !s.known.has(k));
    const removed = s.keys.filter((k) => !keys.includes(k));

    s.keys = keys;
    if (removed.length || added.length) {
      s.queue = s.queue
        .then(() =>
          changed(threads, project, id, s.known, added, removed, () =>
            Array.from(panes)
              .filter((p) => p.project === project)
              .map((p) => p.id),
          ),
        )
        .catch(showPluginError);
    }
  }, [signature, open, id, project, threads]);
  return null;
}
