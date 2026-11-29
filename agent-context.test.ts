import { describe, expect, it } from "vitest";
import { agentConfiguration } from "./agent-context";

const base = { thread: { id: "thr_a", parentThreadId: null }, project: { kind: "standard" as const }, environment: { path: "/w" } };

describe("agentConfiguration", () => {
  it("attaches only the skill and injects no instructions into an owner's chat", () => {
    const out = agentConfiguration({ ...base, origin: { kind: null, pluginId: null } });
    expect(out).toEqual({ tools: [], skills: ["project-folders"], instructions: undefined });
  });
  it("gives a plugin's helper under a chat nothing", () => {
    const out = agentConfiguration({ ...base, thread: { id: "thr_w", parentThreadId: "thr_pm" }, origin: { kind: null, pluginId: "lane-pilot" } });
    expect(out).toEqual({ tools: [], skills: [], instructions: undefined });
  });
  it("keeps the skill for a side chat and for a plugin's own top-level chat", () => {
    expect(agentConfiguration({ ...base, thread: { id: "thr_s", parentThreadId: "thr_a" }, origin: { kind: "fork", pluginId: "side-chat" } })).toEqual({
      tools: [],
      skills: ["project-folders"],
      instructions: undefined,
    });
    expect(agentConfiguration({ ...base, origin: { kind: null, pluginId: "lane-pilot" } })).toEqual({
      tools: [],
      skills: ["project-folders"],
      instructions: undefined,
    });
  });
});
