// BB's composer submits a managed project worktree through this provider.
export const GIT_WORKTREE_PROVIDER_ID = "git-worktree";

/**
 * Creating a new project worktree does not select an existing path. Adopting
 * one must agree with the section's configured path, not just its device.
 */
export function worktreeMatchesFolder(
  inputs: unknown,
  folderPath: string,
): boolean {
  if (
    !inputs ||
    typeof inputs !== "object" ||
    !("kind" in inputs) ||
    inputs.kind !== "existing"
  ) {
    return true; // BB validates the provider's new-worktree inputs.
  }
  return "path" in inputs && inputs.path === folderPath;
}
