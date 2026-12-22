import { useEffect, useMemo } from "react";
import { experimental_useRpcQuery } from "@get-bb/plugin-sdk/app";
import { errorText } from "../../../../error-text";
import { pfDebug } from "../../../shared/ui/debug-log";
import { threadFlagsRpc } from "../thread-flags-contract";
import {
  EMPTY_THREAD_FLAGS,
  type ThreadFlags,
} from "../models/thread-flags";

export interface ThreadFlagsState {
  flags: ThreadFlags;
  /** True only after the first successful read; unknown state is not empty. */
  ready: boolean;
}

/** Thread id -> when the user flagged the chat, stored by the plugin itself. */
export function useThreadFlags(): ThreadFlagsState {
  const query = experimental_useRpcQuery({
    contract: threadFlagsRpc,
    method: "thread_flags_get",
    input: null,
  });
  useEffect(() => {
    if (query.error) {
      pfDebug("thread-flags", "query error", {
        error: errorText(query.error),
      });
    }
  }, [query.error]);
  return useMemo(
    () => ({
      flags: query.data ?? EMPTY_THREAD_FLAGS,
      ready: query.data !== undefined,
    }),
    [query.data],
  );
}
