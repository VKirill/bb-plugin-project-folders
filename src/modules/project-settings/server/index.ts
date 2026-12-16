import type { BbPluginApi, PluginRpcHandlers } from "@get-bb/plugin-sdk";
import { userError } from "../../../../user-error";
import { displayGitRemote } from "../models/display-git-remote";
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
 * to BB's project APIs. Folder add/edit/remove stay on the plugin's copy RPCs.
 */
export function projectSettingsHandlers(
  bb: BbPluginApi,
  changed: () => void,
): PluginRpcHandlers<typeof projectSettingsRpc> {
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
  // BB exposes upsert, not create-if-absent. Serialize writes to the same
  // variable through this plugin so two simultaneous Adds cannot both pass.
  const variableWrites = new Map<string, Promise<void>>();
  const writeVariable = (
    projectId: string,
    name: string,
    operation: "add" | "replace" | "remove",
    work: () => Promise<unknown>,
  ) => {
    const key = JSON.stringify([projectId, name]);
    const previous = variableWrites.get(key) ?? Promise.resolve();
    const write = previous.then(async () => {
      // BB's logger owns level filtering. Never log names, values, URLs or SDK errors.
      bb.log.debug(`[FIX:pr-36] Project variable action: ${operation}`);
      try {
        await work();
        changed();
        bb.log.debug(
          `[FIX:pr-36] Project variable action succeeded: ${operation}`,
        );
        return { ok: true as const };
      } catch (error) {
        bb.log.debug(
          `[FIX:pr-36] Project variable action failed: ${operation}`,
        );
        throw error;
      }
    });
    const tail = write.then(
      () => undefined,
      () => undefined,
    );
    variableWrites.set(key, tail);
    return write.finally(() => {
      if (variableWrites.get(key) === tail) variableWrites.delete(key);
    });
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
          gitRemoteUrl: displayGitRemote(project.gitRemoteUrl),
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
    project_settings_source_set_default: async ({ projectId, sourceId }) => {
      requireFolderSupport();
      await bb.sdk.projects.sources.update({
        projectId,
        sourceId,
        isDefault: true,
        type: "local_path",
      });
      changed();
      return { ok: true };
    },
    project_settings_variable_set: async ({
      projectId,
      name,
      value,
      note,
      operation,
    }) => {
      requireEnvironmentSupport();
      requireVariableName(name);
      return writeVariable(projectId, name, operation, async () => {
        const environment = await bb.sdk.projects.machineEnvironment({
          projectId,
        });
        const exists = environment.variables.some((row) => row.name === name);
        if (operation === "add" && exists)
          throw userError("srv_variable_exists");
        if (operation === "replace" && !exists)
          throw userError("srv_variable_missing");
        await bb.sdk.projects.setMachineEnvironmentVariable({
          projectId,
          name,
          value,
          note,
        });
      });
    },
    project_settings_variable_remove: async ({ projectId, name }) => {
      requireEnvironmentSupport();
      requireVariableName(name);
      return writeVariable(projectId, name, "remove", () =>
        bb.sdk.projects.deleteMachineEnvironmentVariable({ projectId, name }),
      );
    },
  };
}
