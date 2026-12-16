import type { BbPluginApi, PluginRpcHandlers } from "@get-bb/plugin-sdk";
import type { rpcContract } from "../../../../server";
import { isAbsoluteRemote } from "../../../../remote-path";
import { userError } from "../../../../user-error";
import {
  VARIABLE_NAME_PATTERN,
  projectSettingsRpc,
  type ProjectSettings,
} from "../contract";

export { projectSettingsRpc };
export type { ProjectSettings };

/** The plugin's copy workflows; folder edits go through them so the guards
 *  (moves, ownership, sections, chat environments) stay in one place. */
type CopyWorkflows = Pick<
  PluginRpcHandlers<typeof rpcContract>,
  "copy_add" | "copy_edit" | "copy_remove"
>;

const isMissingProject = (e: unknown) =>
  /not.?found|does not exist/i.test(String(e));

/**
 * Strips embedded credentials (user[:pass]@) from a Git remote URL so the
 * settings page never renders or returns a secret token.
 */
export function redactGitRemote(url: string | null): string | null {
  if (url === null) return null;
  const m = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#]*@)/i.exec(url);
  if (!m) return url;
  return m[1] + url.slice(m[1].length + m[2].length);
}

/**
 * The project settings page's server side: reads and edits that go straight
 * to BB's own project APIs, with the same validation the create flow uses.
 */
export function projectSettingsHandlers(
  bb: BbPluginApi,
  changed: () => void,
  copyWorkflows: () => CopyWorkflows,
): PluginRpcHandlers<typeof projectSettingsRpc> {
  const requireAbsolutePath = (path: string) => {
    if (!isAbsoluteRemote(path) || /[\x00-\x1f]/.test(path))
      throw userError("srv_path_not_absolute");
  };
  const requireVariableName = (name: string) => {
    if (!VARIABLE_NAME_PATTERN.test(name) || name.length > 128)
      throw userError("srv_variable_name_invalid");
  };
  // Older BB builds do not expose every project API yet; feature-test instead
  // of checking versions so the page degrades instead of failing.
  const projectsSdk = bb.sdk.projects as unknown as Record<string, unknown>;
  const sourcesSdk = projectsSdk.sources as Record<string, unknown> | undefined;
  const capabilities = {
    folders: ["add", "update", "delete"].every(
      (key) => typeof sourcesSdk?.[key] === "function",
    ),
    defaults: typeof projectsSdk.defaultExecutionOptions === "function",
    environment: [
      "machineEnvironment",
      "setMachineEnvironmentVariable",
      "deleteMachineEnvironmentVariable",
    ].every((key) => typeof projectsSdk[key] === "function"),
  };
  const requireFolderSupport = () => {
    if (!capabilities.folders) throw userError("srv_host_feature_missing");
  };
  const requireEnvironmentSupport = () => {
    if (!capabilities.environment) throw userError("srv_host_feature_missing");
  };
  const findSource = async (projectId: string, sourceId: string) => {
    const project = await bb.sdk.projects
      .get({ projectId })
      .catch((e: unknown) => {
        throw isMissingProject(e) ? userError("srv_project_not_found") : e;
      });
    const source = project.sources.find((s) => s.id === sourceId);
    if (!source) throw userError("srv_copy_missing", { project: project.name });
    return source;
  };
  return {
    project_settings_get: async ({ projectId }): Promise<ProjectSettings> => {
      const [project, defaults, environment, hosts] = await Promise.all([
        bb.sdk.projects.get({ projectId }).catch((e: unknown) => {
          throw isMissingProject(e) ? userError("srv_project_not_found") : e;
        }),
        capabilities.defaults
          ? bb.sdk.projects.defaultExecutionOptions({ projectId })
          : Promise.resolve(null),
        capabilities.environment
          ? bb.sdk.projects.machineEnvironment({ projectId })
          : Promise.resolve(null),
        bb.sdk.hosts.list(),
      ]);
      return {
        capabilities,
        project: {
          id: project.id,
          name: project.name,
          gitRemoteUrl: redactGitRemote(project.gitRemoteUrl),
          createdAt: project.createdAt,
        },
        sources: project.sources.map((s) => ({
          id: s.id,
          hostId: s.hostId,
          path: s.path,
          isDefault: s.isDefault,
        })),
        machines: hosts.map((h) => ({
          id: h.id,
          name: h.name,
          connected: h.status === "connected",
        })),
        defaults:
          defaults === null
            ? null
            : {
                model: defaults.model,
                permissionMode: defaults.permissionMode,
                providerId: defaults.providerId,
                reasoningLevel: defaults.reasoningLevel,
                serviceTier: defaults.serviceTier,
              },
        variables: (environment?.variables ?? []).map((v) => ({
          name: v.name,
          note: v.note,
        })),
        inheritedVariables: (environment?.inheritedVariables ?? []).map(
          (v) => ({
            name: v.name,
            note: v.note,
          }),
        ),
      };
    },
    project_settings_rename: async ({ projectId, name }) => {
      await bb.sdk.projects.update({ projectId, name });
      changed();
      return { ok: true };
    },
    project_settings_source_add: async ({ projectId, hostId, path }) => {
      requireFolderSupport();
      // copy_add owns the folder workflow: move guard, ownership check,
      // mkdir and agent templates.
      await copyWorkflows().copy_add({ projectId, hostId, path });
      return { ok: true };
    },
    project_settings_source_update: async ({
      projectId,
      sourceId,
      path,
      isDefault,
    }) => {
      requireFolderSupport();
      if (path !== undefined) {
        requireAbsolutePath(path);
        const source = await findSource(projectId, sourceId);
        // copy_edit re-bases sections, exports, archives and move records
        // under the old root onto the new path.
        await copyWorkflows().copy_edit({
          projectId,
          hostId: source.hostId,
          path,
        });
      }
      if (isDefault !== undefined) {
        await bb.sdk.projects.sources.update({
          projectId,
          sourceId,
          isDefault,
          type: "local_path",
        });
        changed();
      }
      return { ok: true };
    },
    project_settings_source_remove: async ({ projectId, sourceId }) => {
      requireFolderSupport();
      const source = await findSource(projectId, sourceId);
      // copy_remove keeps the guards: no removal mid-move, no last copy,
      // no device with sections or chat environments left behind.
      await copyWorkflows().copy_remove({ projectId, hostId: source.hostId });
      return { ok: true };
    },
    project_settings_variable_set: async ({ projectId, name, value, note }) => {
      requireEnvironmentSupport();
      requireVariableName(name);
      await bb.sdk.projects.setMachineEnvironmentVariable({
        projectId,
        name,
        value,
        note,
      });
      changed();
      return { ok: true };
    },
    project_settings_variable_remove: async ({ projectId, name }) => {
      requireEnvironmentSupport();
      await bb.sdk.projects.deleteMachineEnvironmentVariable({
        projectId,
        name,
      });
      changed();
      return { ok: true };
    },
  };
}
