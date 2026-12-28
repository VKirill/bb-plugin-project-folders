import { SHARED_FILES_CHANNEL } from "../contract";
import { makeThreadTabsRepository } from "./repositories/thread-tabs";
import { sharedFilesHandlers } from "./handlers/shared-files";
import { makeSharedFilesService } from "./services/shared-files";

export { sharedFilesRpc } from "../contract";
export { makeSharedFilesService } from "./services/shared-files";
export type {
  SharedFilesRepository,
  SharedFilesThreadRow,
} from "./repositories/thread-tabs";

interface SdkLike {
  environments?: Parameters<typeof makeThreadTabsRepository>[1];
  threads: Parameters<typeof makeThreadTabsRepository>[0];
  subscribe?(args: {
    event: "thread:changed";
    callback: (event: {
      id?: string | undefined;
      changes: readonly string[];
    }) => void;
  }): () => void;
}

/** Public server assembly for the module; server.ts wires only this entry point. */
export function createSharedFilesModule(
  sdk: SdkLike,
  publish: (
    channel: string,
    payload: { projectId: string; version: number },
  ) => void,
  debug?: (message: string) => void,
) {
  const service = makeSharedFilesService(
    makeThreadTabsRepository(sdk.threads, sdk.environments),
    {
      announce: (projectId, version) =>
        publish(SHARED_FILES_CHANNEL, { projectId, version }),
      ...(debug ? { debug } : {}),
    },
  );
  let unsubscribe: (() => void) | undefined;
  // From the first request on: with the setting off nothing listens.
  function listen() {
    unsubscribe ??= sdk.subscribe?.({
      event: "thread:changed",
      callback: ({ id, changes }) => {
        if (!id || !changes.includes("tabs-changed")) return;
        // Only follows revisions; every write re-reads the tabs.
        service.refresh(id).catch(() => undefined);
      },
    });
  }
  return {
    handlers: sharedFilesHandlers({
      watch: (input) => {
        listen();
        return service.watch(input);
      },
      pull: (input) => {
        listen();
        return service.pull(input);
      },
      changed: (input) => {
        listen();
        return service.changed(input);
      },
    }),
    service,
    dispose: () => unsubscribe?.(),
  };
}
