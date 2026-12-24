import { useEffect, useRef, useState } from "react";
import { experimental_useRpcQuery, useComposer } from "@get-bb/plugin-sdk/app";
import { z } from "zod";
import { treeReadRpc } from "../tree-data";
import { executionFields, executionSelection, persist } from "./selection";

// BB 0.52 gives embedded composers the same new-thread scope as the main
// editor. Match only the native draft identity and fail closed on unknown keys.
const nativeKey = "bb.promptbox.contents-draft-3";
const storageKey = "project-folders:native-draft:v1";
const record = executionFields.extend({
  projectId: z.string().min(1),
});

function savedSelection(projectId: string) {
  try {
    const saved = record.safeParse(
      JSON.parse(localStorage.getItem(storageKey) ?? "null"),
    );
    if (saved.success && saved.data.projectId === projectId) {
      return executionSelection(saved.data);
    }
  } catch {
    // Malformed or unavailable storage is equivalent to a new draft.
  }
}

export function NativeDraftBanner() {
  const composer = useComposer();
  if (
    composer.key !== nativeKey ||
    composer.scope.kind !== "new-thread" ||
    !composer.scope.projectId
  )
    return null;
  return <NativePreferences projectId={composer.scope.projectId} />;
}

function NativePreferences({ projectId }: { projectId: string }) {
  const { data } = experimental_useRpcQuery({
    contract: treeReadRpc,
    method: "prefs_get",
    input: null,
  });
  const enabled = data?.prefs.view.nativeDraftSettings === true;
  useEffect(() => {
    if (data && !enabled) persist(storageKey, null);
  }, [data, enabled]);
  return enabled ? (
    <NativeObserver key={projectId} projectId={projectId} />
  ) : null;
}

function NativeObserver({ projectId }: { projectId: string }) {
  const composer = useComposer();
  const { selection, isEmpty, isSubmitting } = composer;
  const started = useRef(false);
  const pending = useRef(false);
  const [revision, refresh] = useState(0);
  const submitted = useRef(false);
  const ownSubmission = useRef(false);

  useEffect(() => {
    if (isSubmitting) {
      ownSubmission.current = true;
      return;
    }
    if (!ownSubmission.current) return;
    const timeout = window.setTimeout(() => {
      ownSubmission.current = false;
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [isSubmitting]);

  useEffect(
    () =>
      composer.onSubmitted(() => {
        if (!ownSubmission.current) return;
        ownSubmission.current = false;
        submitted.current = true;
        persist(storageKey, null);
      }),
    [composer],
  );

  useEffect(() => {
    if (isSubmitting) return;
    if (isEmpty) {
      started.current = true;
      submitted.current = false;
      persist(storageKey, null);
      return;
    }
    if (
      pending.current ||
      submitted.current ||
      !selection ||
      selection.projectId !== projectId
    )
      return;
    const parsed = executionFields.safeParse(selection);
    if (!parsed.success) return;
    const current = executionSelection(parsed.data);
    if (!started.current) {
      started.current = true;
      const saved = savedSelection(projectId);
      if (saved && JSON.stringify(saved) !== JSON.stringify(current)) {
        // The host may publish intermediate selections while loading a provider.
        // Wait for reconciliation before saving again, including on rejection.
        pending.current = true;
        void composer
          .setSelection(saved)
          .catch(() => {
            // Keep the host selection if the saved model is no longer available.
          })
          .finally(() => {
            pending.current = false;
            refresh((n) => n + 1);
          });
        return;
      }
    }
    persist(storageKey, JSON.stringify({ projectId, ...current }));
  }, [composer, projectId, selection, isEmpty, isSubmitting, revision]);
  return null;
}
