import {
  experimental_threadDisplayTitle,
  type ComposerInsertPart,
  type ExperimentalThreadDisplayTitleInput,
} from "@get-bb/plugin-sdk/app";

export interface ThreadRefTarget extends ExperimentalThreadDisplayTitleInput {
  projectId?: string | null;
}

export function threadRefText(ids: readonly string[]): string {
  return ids.map((id) => `@thread:${id}`).join(" ");
}

export function buildThreadMentionParts(
  targets: readonly ThreadRefTarget[],
): ComposerInsertPart[] {
  const parts: ComposerInsertPart[] = [];
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]!;
    if (i > 0) parts.push(" ");
    const rawLabel = experimental_threadDisplayTitle(target).trim();
    const label = rawLabel || `@thread:${target.id}`;
    parts.push({
      kind: "thread",
      threadId: target.id,
      ...(target.projectId ? { projectId: target.projectId } : {}),
      label,
      from: 0,
      to: label.length,
    });
  }
  return parts;
}
