import type { ComposerSelection } from "@get-bb/plugin-sdk/app";
import { z } from "zod";
import { GIT_WORKTREE_PROVIDER_ID } from "../section-spawn";

const name = z.string().min(1);
const machine = z.object({ type: z.literal("existing"), hostId: name });
const checkout = z.union([
  z.object({ kind: z.literal("existing"), name }),
  z.object({ kind: z.literal("new"), baseBranch: name }),
]);
const base = z.union([
  z.object({ kind: z.literal("named"), name }),
  z.object({ kind: z.literal("default") }),
]);

// Only remember BB's branch pickers. Never replay arbitrary provider inputs,
// checkout paths, reused environments or requests to provision a machine.
const branchEnvironment = z.union([
  z.object({
    type: z.literal("provider"),
    machine,
    environmentProviderId: z.literal("project-checkout"),
    inputs: z.object({ branch: checkout }),
  }),
  z.object({
    type: z.literal("provider"),
    machine,
    environmentProviderId: z.literal(GIT_WORKTREE_PROVIDER_ID),
    inputs: z.object({ branch: base, folders: z.array(z.string()).optional() }),
  }),
  z.object({
    type: z.literal("host"),
    hostId: name,
    workspace: z.union([
      z.object({ type: z.literal("managed-worktree"), baseBranch: base }),
      z
        .object({ type: z.literal("unmanaged"), branch: checkout })
        .transform((workspace) => ({ ...workspace, path: null })),
    ]),
  }),
]);

export function environmentHostId(
  environment: ComposerSelection["environment"] | undefined,
) {
  if (!environment) return undefined;
  if (environment.type === "host") return environment.hostId;
  if (
    environment.type === "provider" &&
    environment.machine?.type === "existing"
  )
    return environment.machine.hostId;
  return undefined;
}

export function draftBranch(
  value: unknown,
  hostId?: string,
): ComposerSelection["environment"] {
  const parsed = branchEnvironment.safeParse(value);
  if (!parsed.success) return;
  const env = parsed.data;
  const machineId = env.type === "host" ? env.hostId : env.machine.hostId;
  if (!hostId || machineId === hostId) return env;
}
