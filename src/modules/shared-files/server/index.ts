import { makeThreadTabsRepository } from "./repositories/thread-tabs";
import { sharedFilesHandlers } from "./handlers/shared-files";
import { makeSharedFilesService } from "./services/shared-files";

export { sharedFilesRpc } from "../contract";
export { makeSharedFilesService } from "./services/shared-files";
export type {
  SharedFilesRepository,
  SharedFilesThreadRow,
} from "./repositories/thread-tabs";

/** Public server assembly for the module; server.ts wires only this entry point. */
export function createSharedFilesModule(
  threads: Parameters<typeof makeThreadTabsRepository>[0],
) {
  const service = makeSharedFilesService(makeThreadTabsRepository(threads));
  return {
    handlers: sharedFilesHandlers(service),
    service,
  };
}
