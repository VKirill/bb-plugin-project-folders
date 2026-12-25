import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { useComposer, type ComposerSelection } from "@get-bb/plugin-sdk/app";

import { PERMISSION_MODES, type PermissionMode } from "../../../execution";
import { draftBranch } from "./draft-branch";
import type { PopupDestinationPlace } from "./destination-context";

type Draft = {
  key: string;
  projectId: string;
  sent: boolean;
  destination?: PopupDestinationPlace;
};
export type DraftModelSettings = {
  defaultProjectId?: string;
  defaultProviderId?: string;
  defaultModel?: string;
  defaultReasoningLevel?: string;
  defaultServiceTier?: string;
  defaultPermissionMode?: PermissionMode;
  defaultEnvironment?: ComposerSelection["environment"];
};
export type StoredDraftModel = DraftModelSettings & {
  destination?: PopupDestinationPlace;
};
const DraftContext = createContext<Draft | null>(null);
export const PopupDraftProvider = DraftContext.Provider;

function storageKey(key: string) {
  return key + ":model:v1";
}

export function readDraftModel(
  key: string,
  hostId?: string,
  targetProjectId?: string,
): StoredDraftModel {
  try {
    const raw = localStorage.getItem(storageKey(key));
    if (!raw) return {};
    const {
      projectId,
      providerId,
      model,
      reasoningLevel,
      serviceTier,
      permissionMode,
      environment,
      destination,
    } = JSON.parse(raw);
    const mode = PERMISSION_MODES.find((item) => item === permissionMode);
    const foreignProject =
      typeof projectId === "string" &&
      projectId !== "" &&
      typeof targetProjectId === "string" &&
      projectId !== targetProjectId;
    const branch = draftBranch(
      environment,
      foreignProject ? undefined : hostId,
    );
    const place =
      destination &&
      typeof destination === "object" &&
      !Array.isArray(destination) &&
      ((destination as { folderId?: unknown }).folderId === null ||
        typeof (destination as { folderId?: unknown }).folderId === "string")
        ? {
            folderId: (destination as { folderId: string | null }).folderId,
            ...(typeof (destination as { hostId?: unknown }).hostId ===
              "string" && (destination as { hostId?: unknown }).hostId
              ? {
                  hostId: (destination as { hostId: string }).hostId,
                }
              : {}),
          }
        : undefined;
    const defaults: StoredDraftModel = {
      ...(typeof projectId === "string" && projectId
        ? { defaultProjectId: projectId }
        : {}),
      ...(mode ? { defaultPermissionMode: mode } : {}),
      ...(branch ? { defaultEnvironment: branch } : {}),
      ...(place ? { destination: place } : {}),
    };
    if (
      typeof providerId !== "string" ||
      !providerId ||
      typeof model !== "string" ||
      !model
    )
      return defaults;
    return {
      ...defaults,
      defaultProviderId: providerId,
      defaultModel: model,
      defaultReasoningLevel:
        typeof reasoningLevel === "string" ? reasoningLevel : undefined,
      defaultServiceTier:
        typeof serviceTier === "string" ? serviceTier : undefined,
    };
  } catch {
    return {};
  }
}

function persist(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(storageKey(key));
    else localStorage.setItem(storageKey(key), value);
  } catch {
    // A disabled or full store must never block composing or sending.
  }
}

export function finishDraft(draft: Draft) {
  draft.sent = true;
  persist(draft.key, null);
}

// BB binds useComposer to the editor inside this bare banner. Ignore other
// new-thread editors, including ones open alongside the popup.
export function PopupModelBanner() {
  const draft = useContext(DraftContext);
  return draft ? <ModelObserver draft={draft} /> : null;
}

function ModelObserver({ draft }: { draft: Draft }) {
  const composer = useComposer();
  const { selection, isEmpty, isSubmitting } = composer;
  const previous = useRef<{ value: string; empty: boolean } | null>(null);
  useLayoutEffect(() => {
    if (draft.sent || isSubmitting || !selection) return;
    const { providerId, model, reasoningLevel, serviceTier } = selection;
    const projectId = selection.projectId ?? draft.projectId;
    if (
      !projectId &&
      !providerId &&
      !selection.permissionMode &&
      !selection.environment
    )
      return;
    const value = JSON.stringify({
      projectId,
      providerId,
      model,
      reasoningLevel,
      serviceTier,
      permissionMode: selection.permissionMode,
      environment: draftBranch(selection.environment),
      destination: draft.destination,
    });
    const last = previous.current;
    previous.current = { value, empty: isEmpty };
    if (last && !last.empty && isEmpty) persist(draft.key, null);
    else if (!isEmpty || (last && last.value !== value))
      persist(draft.key, value);
  }, [draft, selection, isEmpty, isSubmitting]);
  return null;
}
