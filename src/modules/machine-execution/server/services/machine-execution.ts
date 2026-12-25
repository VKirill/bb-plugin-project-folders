import {
  resolveExecution,
  resolveMachinePin,
  type Execution,
  type ExecutionLayer,
} from "../../../../../execution";
import { userError } from "../../../../../user-error";
import type { LaunchScope } from "../../contract";

type Node = {
  id: string;
  projectId: string;
  parentId: string | null;
  hostId: string;
  path: string;
  name: string;
  kind?: "folder" | "group";
};

type Dependencies<F extends Node> = {
  executionAt(key: string): Execution;
  folders(): F[];
  roots(): Promise<F[]>;
  target(
    scope: LaunchScope,
    options: { allowGroup: true; anyHost: true },
  ): Promise<F>;
  folderAnchor(folder: F): F | null;
  bindFolder(folder: F, hostId: string): F | null;
};

export function makeMachineExecution<F extends Node>(deps: Dependencies<F>) {
  const localLayers = (
    folder: F | null,
    projectId: string,
    skipOwn = false,
  ) => {
    const layers: ExecutionLayer[] = [];
    const visited = new Set<string>();
    for (let cur = folder; cur && !visited.has(cur.id);) {
      visited.add(cur.id);
      if (!(skipOwn && cur === folder))
        layers.push({
          origin: { scope: "folder", folderId: cur.id },
          value: deps.executionAt(`f:${cur.id}`),
        });
      const parentId = cur.parentId;
      cur = parentId
        ? (deps.folders().find((f) => f.id === parentId) ?? null)
        : null;
    }
    if (!(skipOwn && folder === null))
      layers.push({
        origin: { scope: "project", folderId: null },
        value: deps.executionAt(`p:${projectId}`),
      });
    return layers;
  };
  const globalLayer = (): ExecutionLayer => ({
    origin: { scope: "global", folderId: null },
    value: deps.executionAt("g"),
  });
  const machineLayer = (hostId: string): ExecutionLayer => {
    const { hostId: _host, ...value } = deps.executionAt(`m:${hostId}`);
    return { origin: { scope: "machine", folderId: null }, value };
  };

  function executionLayers(
    folder: F | null,
    projectId: string,
    skipOwn = false,
    hostId?: string | null,
  ): ExecutionLayer[] {
    const layers = localLayers(folder, projectId, skipOwn);
    const host = hostId ?? folder?.hostId;
    if (host) layers.push(machineLayer(host));
    layers.push(globalLayer());
    return layers;
  }

  async function launchBase(scope: LaunchScope, strict: boolean) {
    const { hostId, ...withoutHost } = scope;
    const node = await deps.target(
      strict && !scope.folderId ? scope : withoutHost,
      { allowGroup: true, anyHost: true },
    );
    const grouped = node.kind === "group";
    const anchor = grouped
      ? deps.folderAnchor(node)
      : scope.folderId
        ? node
        : null;
    const base =
      anchor ??
      (grouped
        ? await deps.target(
            { projectId: scope.projectId, folderId: null },
            {
              allowGroup: true,
              anyHost: true,
            },
          )
        : node);
    let roots: Promise<F[]> | undefined;
    const copyOn = async (id?: string | null): Promise<F | null> => {
      if (!id) return null;
      if (id === base.hostId) return base;
      return anchor
        ? deps.bindFolder(base, id)
        : ((await (roots ??= deps.roots())).find(
            (root) => root.projectId === scope.projectId && root.hostId === id,
          ) ?? null);
    };
    const selected = await copyOn(
      hostId ?? (grouped && !anchor ? node.hostId : null),
    );
    if (strict && anchor && !grouped && hostId && !selected)
      throw userError("srv_nested_device", { section: node.name });
    return { node, grouped, anchor, base: selected ?? base, copyOn };
  }

  async function launchRead(scope: LaunchScope) {
    const { node, base, copyOn } = await launchBase(scope, false);
    const local = localLayers(scope.folderId ? node : null, scope.projectId);
    const global = globalLayer();
    // A host the user chose themselves wins over a pin while the place really
    // has a copy there. Otherwise only place pins can pick a host. A machine's
    // defaults belong to it and must not be read until a real folder on the
    // launch host has been found.
    const pin = resolveMachinePin([...local, global]);
    const chosen =
      scope.preferHost && scope.hostId && base.hostId === scope.hostId
        ? base
        : null;
    const { hostId, path } =
      chosen ?? (await copyOn(pin?.hostId)) ?? base;
    return {
      place: { hostId, path },
      effective: resolveExecution([...local, machineLayer(hostId), global]),
    };
  }

  async function spawnPlace(
    scope: LaunchScope,
    requestProjectId: string,
    picked?: string,
  ) {
    const { node, grouped, anchor, base, copyOn } = await launchBase(
      scope,
      true,
    );
    if (requestProjectId !== base.projectId)
      throw userError("srv_composer_project_mismatch");
    // The composer may change the seeded device. Follow a valid copy;
    // preserve the existing fallback for an unavailable pinned host.
    const pinnedHost = resolveMachinePin([
      ...localLayers(scope.folderId ? node : null, scope.projectId),
      globalLayer(),
    ])?.hostId;
    const copy = picked && picked !== base.hostId ? await copyOn(picked) : null;
    if (
      anchor &&
      picked &&
      picked !== base.hostId &&
      !copy &&
      picked !== pinnedHost
    )
      throw userError("srv_section_no_folder_selected", { section: base.name });
    return {
      folder: copy ?? base,
      grouped,
      sectionId: anchor?.id ?? null,
      pinnedHost,
    };
  }

  return { executionLayers, launchRead, spawnPlace };
}
