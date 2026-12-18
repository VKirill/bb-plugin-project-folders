import { useMemo } from "react";
import { experimental_useRpcQuery } from "@get-bb/plugin-sdk/app";
import { threadFlagsRpc } from "../thread-flags-contract";

export type ThreadFlags = Readonly<Record<string, number>>;

const EMPTY_FLAGS: ThreadFlags = {};

/** Thread id -> when the user flagged the chat, stored by the plugin itself. */
export function useThreadFlags(): ThreadFlags {
  const query = experimental_useRpcQuery({
    contract: threadFlagsRpc,
    method: "thread_flags_get",
    input: null,
  });
  return useMemo(() => query.data ?? EMPTY_FLAGS, [query.data]);
}
