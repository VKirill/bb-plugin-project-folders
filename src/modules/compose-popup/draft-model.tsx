import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { useComposer, type ComposerSelection } from "@get-bb/plugin-sdk/app";

import { PERMISSION_MODES, type PermissionMode } from "../../../execution";
import { rememberPick } from "../../../section-tree";
import { draftBranch, environmentHostId } from "./draft-branch";
import type { PopupDestination } from "./destination-context";

type Draft = {
  key: string;
  projectId: string;
  sent: boolean;
  destination?: PopupDestination;
  initialValue?: string;
  composerKey?: string;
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
  destination?: PopupDestination;
  /** The machine the draft's environment really uses, even with no picked place. */
  hostId?: string;
};
const DraftContext = createContext<Draft | null>(null);
export const PopupDraftProvider = DraftContext.Provider;

function storageKey(key: string) {
  return key + ":model:v1";
}

export function readDraftModel(key: string, hostId?: string): StoredDraftModel {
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
      hostId: storedHostId,
    } = JSON.parse(raw);
    const mode = PERMISSION_MODES.find((item) => item === permissionMode);
    const branch = draftBranch(environment, hostId);
    const placeData =
      destination &&
      typeof destination === "object" &&
      !Array.isArray(destination)
        ? (destination as {
            projectId?: unknown;
            folderId?: unknown;
            hostId?: unknown;
          })
        : null;
    const destinationProjectId =
      typeof placeData?.projectId === "string" && placeData.projectId
        ? placeData.projectId
        : typeof projectId === "string" && projectId
          ? projectId
          : undefined;
    const place =
      placeData &&
      destinationProjectId &&
      (placeData.folderId === null || typeof placeData.folderId === "string")
        ? {
            projectId: destinationProjectId,
            folderId: placeData.folderId,
            ...(typeof placeData.hostId === "string" && placeData.hostId
              ? { hostId: placeData.hostId }
              : {}),
          }
        : undefined;
    // Drafts written before the machine was stored on its own only carry
    // it inside the branch environment; read it back out of there.
    const machineHostId =
      typeof storedHostId === "string" && storedHostId
        ? storedHostId
        : environmentHostId(draftBranch(environment));
    const defaults: StoredDraftModel = {
      ...(typeof projectId === "string" && projectId
        ? { defaultProjectId: projectId }
        : {}),
      ...(mode ? { defaultPermissionMode: mode } : {}),
      ...(branch ? { defaultEnvironment: branch } : {}),
      ...(place ? { destination: place } : {}),
      ...(machineHostId ? { hostId: machineHostId } : {}),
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
  observations.delete(draft.key);
  if (draft.composerKey) rememberPick(null, draft.composerKey);
}

export function draftModelValue(
  selection: {
    projectId?: string;
    providerId?: string;
    model?: string;
    reasoningLevel?: string;
    serviceTier?: string;
    permissionMode?: PermissionMode;
    environment?: ComposerSelection["environment"];
  },
  fallbackProjectId: string,
  destination?: PopupDestination,
) {
  const projectId = selection.projectId ?? fallbackProjectId;
  const selectedHostId = environmentHostId(selection.environment);
  const effectiveDestination =
    destination?.projectId === projectId
      ? {
          projectId: destination.projectId,
          folderId: destination.folderId,
          // A machineless environment (reusing another one, provisioning a
          // new machine) must not keep the host the destination was picked
          // on: the real machine lives inside the environment itself.
          ...(selectedHostId ? { hostId: selectedHostId } : {}),
        }
      : undefined;
  return JSON.stringify({
    projectId,
    providerId: selection.providerId,
    model: selection.model,
    reasoningLevel: selection.reasoningLevel,
    serviceTier: selection.serviceTier,
    permissionMode: selection.permissionMode,
    environment: draftBranch(selection.environment),
    destination: effectiveDestination,
    hostId: selectedHostId,
  });
}

type Observation = { value: string; empty: boolean };
const observations = new Map<string, Observation>();

export function forgetDraftObservation(key: string) {
  observations.delete(key);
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
  const previous = useRef<Observation | null>(
    observations.get(draft.key) ?? null,
  );
  useLayoutEffect(() => {
    if (draft.sent || isSubmitting || !selection) return;
    if (composer.key && draft.composerKey !== composer.key)
      draft.composerKey = composer.key;
    const value = draftModelValue(
      selection,
      draft.projectId,
      draft.destination,
    );
    const last = previous.current ?? observations.get(draft.key) ?? null;
    const baseline = last?.value ?? draft.initialValue;
    const next = { value, empty: isEmpty };
    previous.current = next;
    observations.set(draft.key, next);
    if (last && !last.empty && isEmpty) {
      persist(draft.key, null);
      // The section pick belongs to this draft: erasing the draft erases it
      // too, or it would replace the next draft's own initial section.
      if (composer.key) rememberPick(null, composer.key);
    } else if (!isEmpty || (baseline !== undefined && baseline !== value))
      persist(draft.key, value);
  }, [draft, selection, isEmpty, isSubmitting]);
  return null;
}
