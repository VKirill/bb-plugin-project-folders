/** The slice of BB's agent-configuration context this plugin reads. */
export type AgentContextInput = {
  thread: { id: string; parentThreadId: string | null };
  project: { kind: "standard" | "personal" };
  environment: { path: string | null } | null;
  origin?: { kind: "fork" | null; pluginId: string | null } | null;
};

/**
 * A background helper another plugin spawned under a chat (a Lane Pilot writer, critic, analyst…): its brief already names
 * its folder and rules. A side chat is a fork of the owner's chat and keeps the skill.
 */
export const pluginHelperThread = (ctx: AgentContextInput): boolean =>
  !!ctx.origin?.pluginId && ctx.origin.pluginId !== "side-chat" && ctx.thread.parentThreadId !== null;

export function agentConfiguration(ctx: AgentContextInput): {
  tools: never[]; skills: string[]; instructions: undefined;
} {
  if (pluginHelperThread(ctx)) return { tools: [], skills: [], instructions: undefined };
  return { tools: [], skills: ["project-folders"], instructions: undefined };
}
