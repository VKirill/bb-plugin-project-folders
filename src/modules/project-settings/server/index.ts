import type { BbPluginApi, PluginRpcHandlers } from "@get-bb/plugin-sdk";
import { isAbsoluteRemote, normalizeRemote } from "../../../../remote-path";
import { userError } from "../../../../user-error";
import {
  VARIABLE_NAME_PATTERN,
  projectSettingsRpc,
  type ProjectSettings,
} from "../contract";

export { projectSettingsRpc };
export type { ProjectSettings };

const isMissingProject = (e: unknown) =>
  /not.?found|does not exist/i.test(String(e));

/**
 * The project settings page's server side: reads and edits that go straight
 * to BB's own project APIs, with the same validation the create flow uses.
 */
export function projectSettingsHandlers(
  bb: BbPluginApi,
  connectedHost: (hostId: string) => Promise<{ id: string }>,
  changed: () => void,
): PluginRpcHandlers<typeof projectSettingsRpc> {
  const requireAbsolutePath = (path: string) => {
    if (!isAbsoluteRemote(path) || /[\x00-\x1f]/.test(path))
      throw userError("srv_path_not_absolute");
  };
  const requireVariableName = (name: string) => {
    if (!VARIABLE_NAME_PATTERN.test(name) || name.length > 128)
      throw userError("srv_variable_name_invalid");
  };
  return {
    project_settings_get: async ({ projectId }): Promise<ProjectSettings> => {
      const [project, defaults, environment, hosts] = await Promise.all([
        bb.sdk.projects
          .get({ projectId })
          .catch((e: unknown) => {
            throw isMissingProject(e)
              ? userError("srv_project_not_found")
              : e;
          }),
        bb.sdk.projects.defaultExecutionOptions({ projectId }),
        bb.sdk.projects.machineEnvironment({ projectId }),
        bb.sdk.hosts.list(),
      ]);
      return {
        project: {
          id: project.id,
          name: project.name,
          gitRemoteUrl: project.gitRemoteUrl,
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
        variables: environment.variables.map((v) => ({
          name: v.name,
          note: v.note,
        })),
        inheritedVariables: environment.inheritedVariables.map((v) => ({
          name: v.name,
          note: v.note,
        })),
      };
    },
    project_settings_rename: async ({ projectId, name }) => {
      await bb.sdk.projects.update({ projectId, name });
      changed();
      return { ok: true };
    },
    project_settings_source_add: async ({ projectId, hostId, path }) => {
      requireAbsolutePath(path);
      const host = await connectedHost(hostId);
      await bb.sdk.projects.sources.add({
        projectId,
        hostId: host.id,
        path: normalizeRemote(path),
        type: "local_path",
      });
      changed();
      return { ok: true };
    },
    project_settings_source_update: async ({
      projectId,
      sourceId,
      path,
      isDefault,
    }) => {
      if (path !== undefined) requireAbsolutePath(path);
      await bb.sdk.projects.sources.update({
        projectId,
        sourceId,
        ...(path === undefined ? {} : { path: normalizeRemote(path) }),
        ...(isDefault === undefined ? {} : { isDefault }),
        type: "local_path",
      });
      changed();
      return { ok: true };
    },
    project_settings_source_remove: async ({ projectId, sourceId }) => {
      await bb.sdk.projects.sources.delete({ projectId, sourceId });
      changed();
      return { ok: true };
    },
    project_settings_variable_set: async ({ projectId, name, value, note }) => {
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
      await bb.sdk.projects.deleteMachineEnvironmentVariable({
        projectId,
        name,
      });
      changed();
      return { ok: true };
    },
  };
}