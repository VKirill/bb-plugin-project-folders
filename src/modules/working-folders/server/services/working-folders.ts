import { isAbsoluteRemote, resolveRemote } from "../../../../../remote-path";
import { userError } from "../../../../../user-error";
import type { ProjectFoldersRepository } from "../repositories/project-folders";

type Scope = { projectId: string; hostId: string };

export function makeWorkingFolders(deps: {
  repository: ProjectFoldersRepository;
  ensureConnected(hostId: string): Promise<unknown>;
  warn(message: string): void;
}) {
  const { repository } = deps;
  const unavailable = () => userError("srv_working_folders_unavailable");
  const noCheckout = () => userError("srv_project_no_folder_device");

  async function fromBB<T>(
    action: "checkout" | "list" | "add" | "remove",
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      // BB 0.51 returns the same error code for these three path conflicts.
      const message = error instanceof Error ? error.message : "";
      if (action === "add") {
        if (/\bis the main folder\b/.test(message))
          throw userError("srv_working_folder_root");
        if (/\bcontains the main folder\b/.test(message))
          throw userError("srv_working_folder_ancestor");
        if (/\bis inside the main folder\b/.test(message))
          throw userError("srv_working_folder_inside");
      }
      deps.warn(`Native working folders: BB rejected ${action}`);
      throw userError("srv_working_folders_failed");
    }
  }

  const checkout = ({ projectId, hostId }: Scope) =>
    fromBB("checkout", () => repository.checkout(projectId, hostId));

  return {
    available: () => repository.folders() !== undefined,
    async list(scope: Scope) {
      const api = repository.folders();
      const source = api && (await checkout(scope));
      if (!api || !source) return { available: false, folders: [] };
      const extra = await fromBB("list", () =>
        api.list({ projectId: scope.projectId, sourceId: source.id }),
      );
      return {
        available: true,
        folders: [
          { id: `main:${source.id}`, path: source.path, kind: "main" as const },
          ...extra.map(({ id, path }) => ({
            id,
            path,
            kind: "external" as const,
          })),
        ],
      };
    },
    async add(scope: Scope, path: string) {
      const api = repository.folders();
      if (!api) throw unavailable();
      if (!isAbsoluteRemote(path) || /[\x00-\x1f]/.test(path))
        throw userError("srv_path_not_absolute");
      await deps.ensureConnected(scope.hostId);
      const source = await checkout(scope);
      if (!source) throw noCheckout();
      const { id, path: addedPath } = await fromBB("add", () =>
        api.add({
          projectId: scope.projectId,
          sourceId: source.id,
          path: resolveRemote(path),
        }),
      );
      return { id, path: addedPath, kind: "external" as const };
    },
    async remove(scope: Scope, folderId: string) {
      const api = repository.folders();
      if (!api) throw unavailable();
      const source = await checkout(scope);
      if (!source) throw noCheckout();
      await fromBB("remove", () =>
        api.remove({
          projectId: scope.projectId,
          sourceId: source.id,
          folderId,
        }),
      );
    },
  };
}
