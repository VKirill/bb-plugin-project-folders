import type Database from "better-sqlite3";
import type {
  BbPluginApi,
  PluginRpcHandlers,
  PluginThreadEventPayloads,
} from "@get-bb/plugin-sdk";
import { userError } from "../../../../user-error";
import { chatTitlesRpc, chatTitlesTag } from "../contract";
import {
  mayRename,
  newTitleRecord,
  observeTitle,
  recordFailure,
  recordSuccess,
} from "../models/policy";
import { failureMessage, TitleFailure, makeTitleHelper } from "./helper";
import { makeChatTitlesRepository } from "./repository";

export { chatTitlesRpc } from "../contract";
export { CHAT_TITLES_MIGRATION } from "./repository";

type Thread = PluginThreadEventPayloads["thread.created"]["thread"];
type Result = { title: string | null; changed: boolean };

export function createChatTitlesModule(bb: BbPluginApi, db: Database.Database) {
  const repo = makeChatTitlesRepository(db);
  const helper = makeTitleHelper(bb);
  const running = new Map<string, Promise<Result>>();
  let epoch = 0;
  const typedDuringRun = new Map<string, string>();
  // BB may emit the generated title before its RPC resolves. Retain the
  // preceding distinct value too, so we can distinguish a header edit.
  const observedDuringWrite = new Map<string, (string | null)[]>();
  const changed = () => bb.rpc.experimental_invalidate([chatTitlesTag]);

  function observe(thread: Thread) {
    if (running.has(thread.id)) {
      const values = observedDuringWrite.get(thread.id);
      if (values && values.at(-1) !== thread.title) {
        values.push(thread.title);
        if (values.length > 2) values.shift();
      }
      return;
    }
    const record = repo.get(thread.id);
    if (!record || record.manual) return;
    const next = observeTitle(record, thread.title);
    if (next !== record) repo.put(next);
  }

  async function generate(
    threadId: string,
    automatic?: () => boolean,
  ): Promise<Result> {
    const before = await bb.sdk.threads.get({ threadId });
    const { model } = repo.config();
    const current = () =>
      !typedDuringRun.has(threadId) && (!automatic || automatic());
    const skipped = { title: before.title, changed: false };
    if (
      !current() ||
      (automatic &&
        (!model ||
          before.title ||
          before.deletedAt !== null ||
          before.archivedAt !== null))
    )
      return skipped;
    const values = [before.title];
    observedDuringWrite.set(threadId, values);
    let title: string | null;
    if (model) {
      title = await helper.generate(before, model, current);
      if (!title || !current()) return skipped;
      const now = await bb.sdk.threads.get({ threadId });
      if (!current() || (automatic && now.archivedAt !== null)) return skipped;
      if (now.title !== before.title || now.deletedAt !== null) {
        if (now.deletedAt === null) markTyped(threadId, now.title);
        return { title: now.title, changed: false };
      }
      if (title !== before.title)
        await bb.sdk.threads.update({ threadId, title });
    } else {
      // This API writes before returning and has no precondition. Manual only.
      title = (await bb.sdk.threads.experimental_regenerateTitle({ threadId }))
        .title;
    }
    const headerEdit = () =>
      values
        .slice()
        .reverse()
        .find((value) => value !== title && value !== before.title);
    const typed = typedDuringRun.get(threadId) ?? headerEdit();
    if (typed !== undefined) {
      const now = await bb.sdk.threads.get({ threadId });
      const latest = typedDuringRun.get(threadId) ?? headerEdit() ?? typed;
      if (now.deletedAt === null && now.title === title && title !== latest)
        await bb.sdk.threads.update({ threadId, title: latest });
      if (now.deletedAt === null)
        markTyped(threadId, now.title === title ? latest : now.title);
      return { title: latest, changed: false };
    }
    if (title && current())
      repo.put(
        recordSuccess(
          repo.get(threadId) ?? newTitleRecord(threadId),
          title,
          before.title,
        ),
      );
    changed();
    return { title, changed: title !== before.title };
  }

  function generateOnce(
    threadId: string,
    automatic?: () => boolean,
  ): Promise<Result> {
    const current = running.get(threadId);
    if (current) return current;
    const run = generate(threadId, automatic).finally(() => {
      running.delete(threadId);
      typedDuringRun.delete(threadId);
      observedDuringWrite.delete(threadId);
    });
    running.set(threadId, run);
    return run;
  }

  async function autoName(threadId: string) {
    const config = repo.config();
    if (!config.enabled || !config.model || running.has(threadId)) return;
    const start = epoch;
    const current = () => {
      if (
        epoch !== start ||
        JSON.stringify(config) !== JSON.stringify(repo.config())
      )
        return false;
      const record = repo.get(threadId);
      return !!record && mayRename(record, Date.now());
    };
    if (!current()) return;
    const thread = await bb.sdk.threads.get({ threadId });
    observe(thread);
    if (
      !current() ||
      running.has(threadId) ||
      thread.title ||
      thread.archivedAt !== null ||
      thread.deletedAt !== null
    )
      return;
    try {
      await generateOnce(threadId, current);
    } catch (error) {
      const latest = repo.get(threadId);
      if (!latest || !current()) return;
      const code =
        error instanceof TitleFailure ? error.code : "title_provider_failed";
      const failed = recordFailure(latest, code, Date.now());
      repo.put(failed);
      changed();
      bb.log.warn(`Chat title failed (attempt ${failed.attempts}): ${code}`);
    }
  }

  function markTyped(threadId: string, title: string | null) {
    const record =
      repo.get(threadId) ??
      (repo.config().enabled ? newTitleRecord(threadId) : null);
    if (!record) return;
    repo.put({
      ...record,
      observed: title,
      manual: true,
      attempts: 0,
      lastError: null,
    });
    changed();
  }

  bb.events.on("thread.created", ({ thread }) => {
    if (
      helper.isHelper(thread) ||
      !repo.config().enabled ||
      thread.visibility === "hidden" ||
      thread.parentThreadId !== null
    )
      return;
    // A chat that starts with a title was named by whoever created it.
    repo.put({
      ...newTitleRecord(thread.id),
      observed: thread.title,
      manual: !!thread.title,
    });
  });
  bb.events.on("experimental_thread.events", ({ thread }) => observe(thread));
  bb.events.on("thread.idle", ({ thread, lastAssistantText }) => {
    if (!repo.config().enabled || !lastAssistantText) return;
    void autoName(thread.id).catch(() => bb.log.warn("Chat title skipped"));
  });
  bb.events.on("thread.failed", ({ thread, error }) =>
    helper.noteFailure(thread.id, error),
  );
  bb.events.on("thread.deleted", ({ thread }) => {
    if (repo.remove(thread.id)) changed();
  });
  bb.onDispose(() => helper.dispose());

  const handlers: PluginRpcHandlers<typeof chatTitlesRpc> = {
    chat_titles_get: (input) => ({
      config: repo.config(),
      undo: repo.undo(input?.threadIds ?? []),
      failures: repo.failures().map((row) => ({
        ...row,
        error: failureMessage(row.error, repo.config().model).message,
      })),
    }),
    chat_titles_save: (config) => {
      const modelChanged =
        JSON.stringify(repo.config().model) !== JSON.stringify(config.model);
      if (modelChanged || repo.config().enabled !== config.enabled) epoch++;
      repo.saveConfig(config);
      if (modelChanged) repo.resetFailures();
      changed();
      return config;
    },
    chat_title_generate: async ({ threadId }) => {
      const { model } = repo.config();
      try {
        return await generateOnce(threadId);
      } catch (error) {
        throw failureMessage(
          error instanceof TitleFailure
            ? error.code
            : model
              ? "title_provider_failed"
              : "title_service_failed",
          model,
        );
      }
    },
    chat_title_restore: async ({ threadId }) => {
      const record = repo.get(threadId);
      const thread = await bb.sdk.threads.get({ threadId });
      if (!record?.written || thread.title !== record.written)
        throw userError("title_restore_changed");
      await bb.sdk.threads.update({ threadId, title: record.previous });
      // Going back is the user's choice: automatic naming stays away.
      repo.put({
        ...record,
        observed: record.previous,
        manual: true,
        written: null,
        previous: null,
      });
      changed();
      return { title: record.previous };
    },
    chat_title_typed: ({ threadId, title }) => {
      if (running.has(threadId)) typedDuringRun.set(threadId, title);
      markTyped(threadId, title);
      return { ok: true };
    },
  };

  return {
    handlers,
    isHelper: helper.isHelper,
    isHelperId: helper.isHelperId,
  };
}
