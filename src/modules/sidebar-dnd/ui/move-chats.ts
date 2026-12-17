import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { Folder } from "../../../../server";
import { errorText } from "../../../../error-text";
import { pfDebug } from "../../../shared/ui/debug-log";
import {
  dropReasonText,
  evaluateDrop,
  type DropRuleContext,
} from "../models/drop-rules";

export interface MoveChatsRpc {
  call(
    method: "thread_move",
    input: {
      threadId: string;
      projectId: string;
      folderId: string | null;
      hostId: string;
    },
  ): Promise<{ path: string; asked: boolean }>;
  call(
    method: "thread_place",
    input: {
      threadId: string;
      projectId: string;
      folderId: string | null;
    },
  ): Promise<unknown>;
}

export interface MoveChatsFailure {
  readonly threadId: string;
  readonly error: string;
  readonly rawError: unknown;
}

export interface MoveChatsResult {
  readonly moved: number;
  readonly movedChats: readonly PluginSidebarThread[];
  readonly total: number;
  readonly refusedCount: number;
  readonly refusalReason: string | null;
  readonly askedPaths: readonly string[];
  readonly failures: readonly MoveChatsFailure[];
}

export async function moveChats(args: {
  rpc: MoveChatsRpc;
  chats: readonly PluginSidebarThread[];
  folder: Folder;
  root: boolean;
  context: DropRuleContext;
}): Promise<MoveChatsResult> {
  const { rpc, chats, folder, root, context } = args;
  const evaluation = evaluateDrop(chats, folder, root, context);
  const refusalReason = dropReasonText(evaluation.reasonCode);

  if (evaluation.accepted.length === 0) {
    return {
      moved: 0,
      movedChats: [],
      total: chats.length,
      refusedCount: evaluation.refused.length,
      refusalReason,
      askedPaths: [],
      failures: [],
    };
  }

  const movedChats: PluginSidebarThread[] = [];
  const askedPaths: string[] = [];
  const failures: MoveChatsFailure[] = [];

  for (const item of evaluation.accepted) {
    try {
      if (item.sameDevice) {
        const result = await rpc.call("thread_move", {
          threadId: item.threadId,
          projectId: item.projectId,
          folderId: item.folderId,
          hostId: item.hostId,
        });
        if (result.asked && result.path) {
          askedPaths.push(result.path);
        }
      } else {
        await rpc.call("thread_place", {
          threadId: item.threadId,
          projectId: item.projectId,
          folderId: item.folderId,
        });
      }
      movedChats.push(item.chat);
    } catch (error) {
      const message = errorText(error);
      pfDebug("dnd", "move-failed", {
        threadId: item.threadId,
        error: message,
      });
      failures.push({
        threadId: item.threadId,
        error: message,
        rawError: error,
      });
    }
  }

  return {
    moved: movedChats.length,
    movedChats,
    total: chats.length,
    refusedCount: evaluation.refused.length,
    refusalReason,
    askedPaths,
    failures,
  };
}
