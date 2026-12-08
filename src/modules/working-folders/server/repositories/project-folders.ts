import type { BbPluginApi } from "@get-bb/plugin-sdk";

type Projects = BbPluginApi["sdk"]["projects"];
type Checkout = { projectId: string; sourceId: string };
type NativeFolder = { id: string; path: string };

type NativeFolders = {
  list(args: Checkout): Promise<NativeFolder[]>;
  add(args: Checkout & { path: string }): Promise<NativeFolder>;
  remove(args: Checkout & { folderId: string }): Promise<unknown>;
};

// The project's pinned SDK predates this optional runtime area.
function nativeFolders(projects: Projects): NativeFolders | undefined {
  const sources: Projects["sources"] & {
    experimental_folders?: Partial<NativeFolders>;
  } = projects.sources;
  const folders = sources?.experimental_folders;
  return typeof folders?.list === "function" &&
    typeof folders.add === "function" &&
    typeof folders.remove === "function"
    ? (folders as NativeFolders)
    : undefined;
}

export function projectFoldersRepository(getProjects: () => Projects) {
  return {
    folders: () => nativeFolders(getProjects()),
    async checkout(projectId: string, hostId: string) {
      const project = (await getProjects().list()).find(
        (p) => p.id === projectId,
      );
      return project?.sources.find(
        (s) => s.type === "local_path" && s.hostId === hostId,
      );
    },
  };
}

export type ProjectFoldersRepository = ReturnType<
  typeof projectFoldersRepository
>;
