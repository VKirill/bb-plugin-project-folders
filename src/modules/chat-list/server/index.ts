import { threadContextUsageHandlers } from "./handlers/thread-context-usage";
import { makeThreadContextReader, type ThreadContextSdk } from "./repositories/thread-context";
import { makeThreadContextUsageService } from "./services/thread-context-usage";

export { threadContextUsageRpc } from "../context-usage-contract";

export function makeThreadContextUsageHandlers(threads: ThreadContextSdk) {
  return threadContextUsageHandlers(
    makeThreadContextUsageService(makeThreadContextReader(threads)),
  );
}
