import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { userError } from "../../../../user-error";
import type { TitleModel } from "../models/config";
import {
  buildTitlePrompt,
  buildTranscript,
  cleanTitle,
} from "../models/prompt";

const HELPER_TITLE = "Chat title helper";
const POLL_MS = 1_000;
const TIMEOUT_MS = 90_000;

type HelperThread = {
  id: string;
  title: string | null;
  visibility: string;
  originPluginId: string | null;
};
type Target = {
  id: string;
  environmentId: string | null;
  archivedAt: number | null;
};

// Only plugin-created failures can cross the SDK boundary.
export class TitleFailure extends Error {
  constructor(
    readonly code:
      | "title_model_unavailable"
      | "title_provider_failed"
      | "title_no_messages"
      | "title_empty"
      | "title_timeout"
      | "title_service_failed",
  ) {
    super(code);
  }
}

export function failureMessage(code: string, pin: TitleModel | null) {
  const provider = pin?.providerId.slice(0, 100) ?? "BB";
  switch (code) {
    case "title_model_unavailable":
      return userError(code, {
        provider,
        model: pin?.model.slice(0, 100) ?? "",
      });
    case "title_timeout":
      return userError(code, { provider, seconds: String(TIMEOUT_MS / 1000) });
    case "title_empty":
    case "title_provider_failed":
      return userError(code, { provider });
    case "title_no_messages":
      return userError(code);
    default:
      return userError("title_service_failed");
  }
}

/** Asks a chosen model for a title through a short hidden chat. */
export function makeTitleHelper(bb: BbPluginApi) {
  const ids = new Set<string>();
  const errors = new Set<string>();
  let disposed = false;
  // A title needs no tools. One that asks for permission has gone astray.
  bb.events.on("interaction.pending", ({ thread }) => {
    if (ids.has(thread.id)) errors.add(thread.id);
  });
  const sleep = () => new Promise((resolve) => setTimeout(resolve, POLL_MS));

  async function checkModel(target: Target, pin: TitleModel) {
    const query = { providerId: pin.providerId, selectedModel: pin.model };
    const catalog = await bb.sdk.providers.models(
      target.environmentId
        ? { ...query, environmentId: target.environmentId }
        : query,
    );
    const models = [...catalog.models, ...(catalog.selectedOnlyModels ?? [])];
    // An empty catalog says nothing about the model; let the provider decide.
    if (
      models.length > 0 &&
      !models.some((m) => m.id === pin.model || m.model === pin.model)
    )
      throw new TitleFailure("title_model_unavailable");
  }

  /**
   * BB has no tool-free mode, and the prompt quotes a conversation that may
   * talk the model into using one. So the helper never sees the repository: it
   * gets an empty folder of its own, the only place `accept-edits` lets it write.
   */
  async function emptyFolder(target: Target) {
    const projects = await bb.sdk.projects.list({ includePersonal: true });
    const personal = projects.find((p) => p.kind === "personal");
    if (!personal) throw new Error("BB has no personal folder");
    const hostId = target.environmentId
      ? (
          await bb.sdk.environments.get({
            environmentId: target.environmentId,
          })
        ).hostId
      : null;
    return {
      projectId: personal.id,
      environment: {
        type: "host" as const,
        ...(hostId ? { hostId } : {}),
        workspace: { type: "personal" as const },
      },
    };
  }

  async function answer(helperId: string) {
    const deadline = Date.now() + TIMEOUT_MS;
    while (!disposed && Date.now() < deadline) {
      const refusal = errors.has(helperId);
      if (refusal) throw new TitleFailure("title_provider_failed");
      const { status, deletedAt } = await bb.sdk.threads.get({
        threadId: helperId,
      });
      if (status === "idle") {
        const { output } = await bb.sdk.threads.output({ threadId: helperId });
        const title = cleanTitle(output ?? "");
        if (!title) throw new TitleFailure("title_empty");
        return title;
      }
      if (status === "error" || deletedAt !== null) {
        // The event with the reason can land just after the status.
        if (!errors.has(helperId)) await sleep();
        throw new TitleFailure("title_provider_failed");
      }
      await sleep();
    }
    throw new TitleFailure("title_timeout");
  }

  return {
    /** Also remembers the id, so the chat is recognized after it is deleted. */
    isHelper(thread: HelperThread): boolean {
      if (
        thread.visibility !== "hidden" ||
        thread.originPluginId !== bb.pluginId ||
        thread.title !== HELPER_TITLE
      )
        return ids.has(thread.id);
      ids.add(thread.id);
      return true;
    },
    isHelperId: (threadId: string) => ids.has(threadId),
    noteFailure(threadId: string, error: string | null) {
      if (error && ids.has(threadId)) errors.add(threadId);
    },
    dispose() {
      disposed = true;
    },
    async generate(
      target: Target,
      pin: TitleModel,
      current: () => boolean,
    ): Promise<string | null> {
      const { items } = await bb.sdk.threads.conversationOutline({
        threadId: target.id,
      });
      const transcript = buildTranscript(items);
      if (!transcript) throw new TitleFailure("title_no_messages");
      if (!current()) return null;
      await checkModel(target, pin);
      if (!current()) return null;
      const folder = await emptyFolder(target);
      if (!current()) return null;
      let helperId: string;
      try {
        const helper = await bb.sdk.threads.spawn({
          ...folder,
          prompt: buildTitlePrompt(transcript),
          title: HELPER_TITLE,
          providerId: pin.providerId,
          model: pin.model,
          ...(pin.reasoningLevel ? { reasoningLevel: pin.reasoningLevel } : {}),
          ...(pin.serviceTier ? { serviceTier: pin.serviceTier } : {}),
          permissionMode: "accept-edits",
          visibility: "hidden",
          // BB removes a stray helper with its chat; the owner must be live.
          ...(target.archivedAt === null
            ? { lifecycleOwnerThreadId: target.id }
            : {}),
        });
        helperId = helper.id;
      } catch {
        throw new TitleFailure("title_provider_failed");
      }
      ids.add(helperId);
      try {
        return await answer(helperId);
      } finally {
        errors.delete(helperId);
        await bb.sdk.threads.stop({ threadId: helperId }).catch(() => {});
        await bb.sdk.threads
          .delete({ threadId: helperId, childThreadsConfirmed: true })
          .catch(() => bb.log.warn("Could not delete title helper"));
      }
    },
  };
}
