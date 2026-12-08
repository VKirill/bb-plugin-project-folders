import type { PluginRpcHandlers } from "@get-bb/plugin-sdk";
import type { workingFolderRpc } from "../../contract";
import type { makeWorkingFolders } from "../services/working-folders";

export function workingFolderHandlers(
  service: ReturnType<typeof makeWorkingFolders>,
  changed: () => void,
): PluginRpcHandlers<typeof workingFolderRpc> {
  return {
    project_working_folders_capability: () => ({
      available: service.available(),
    }),
    project_working_folders: (scope) => service.list(scope),
    project_working_folder_add: async ({ path, ...scope }) => {
      const result = await service.add(scope, path);
      changed();
      return result;
    },
    project_working_folder_remove: async ({ folderId, ...scope }) => {
      await service.remove(scope, folderId);
      changed();
      return { ok: true };
    },
  };
}
