import { useEffect, useMemo } from "react";
import { experimental_useRpcQuery } from "@get-bb/plugin-sdk/app";
import { errorText } from "../../../../error-text";
import { pfDebug } from "../../../shared/ui/debug-log";
import { threadFlagsRpc } from "../thread-flags-contract";
import {
  EMPTY_THREAD_FLAGS,
  type ThreadFlags,
} from "../models/thread-flags";

/** Thread id -> when the user flagged the chat, stored by the plugin itself. */
export function useThreadFlags(): ThreadFlags {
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
  return useMemo(() => query.data ?? EMPTY_THREAD_FLAGS, [query.data]);
}
