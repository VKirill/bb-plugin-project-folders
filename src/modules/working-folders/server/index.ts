import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { workingFolderHandlers } from "./handlers/working-folders";
import { projectFoldersRepository } from "./repositories/project-folders";
import { makeWorkingFolders } from "./services/working-folders";

export { workingFolderRpc } from "../contract";

export function makeWorkingFolderHandlers(
  bb: BbPluginApi,
  ensureConnected: (hostId: string) => Promise<unknown>,
  changed: () => void,
) {
  return workingFolderHandlers(
    makeWorkingFolders({
      repository: projectFoldersRepository(() => bb.sdk.projects),
      ensureConnected,
      warn: (message) => bb.log.warn(message),
    }),
    changed,
  );
}
