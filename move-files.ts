import { lstat, realpath, rename, symlink, readlink, unlink } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { userError } from "./user-error";
export const within = (p: string, root: string) =>
  p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
async function stat(p: string) {
  try {
    return await lstat(p);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
export async function inspectMove(input: {
  source: string;
  destination: string;
}) {
  if (process.platform === "win32") throw userError("file_unsupported_os");
  const source = path.resolve(input.source),
    destination = path.resolve(input.destination);
  if (
    !path.isAbsolute(input.source) ||
    !path.isAbsolute(input.destination) ||
    /[\x00-\x1f]/.test(source + destination)
  )
    throw userError("file_paths_not_absolute");
  if (within(destination, source) || within(source, destination))
    throw userError("file_paths_nested", { source, destination });
  const src = await stat(source),
    dst = await stat(destination);
  const parent = await realpath(path.dirname(destination));
  if (parent !== path.dirname(destination))
    throw userError("file_dest_symlink_parent", { path: destination });
  if (
    src?.isSymbolicLink() &&
    dst?.isDirectory() &&
    (await readlink(source)) === destination
  )
    return { source, destination, moved: true };
  if (!src?.isDirectory() || src.isSymbolicLink())
    throw userError("file_source_not_dir", { path: source });
  if ((await realpath(source)) !== source)
    throw userError("file_source_symlink_parent", { path: source });
  const home = await realpath(os.homedir());
  for (const protectedPath of [
    home,
    process.cwd(),
    path.join(home, ".bb"),
    path.join(home, ".bb-machines"),
  ])
    if (within(protectedPath, source))
      throw userError("file_source_protected", { path: source });
  if (dst) throw userError("file_dest_exists", { path: destination });
  const parentStat = await lstat(parent);
  if (src.dev !== parentStat.dev)
    throw userError("file_other_volume", { path: source });
  // A linked worktree needs git worktree repair and its external repository; do not move it implicitly.
  if ((await stat(path.join(source, ".git")))?.isFile())
    throw userError("file_worktree_linked", { path: source });
  return { source, destination, moved: false };
}
export async function moveDirectory(input: {
  source: string;
  destination: string;
  leaveSymlink?: boolean;
}) {
  const plan = await inspectMove(input);
  if (plan.moved) return plan;
  // rename is same-volume; all files, including dotfiles and internal symlinks, move together.
  await rename(plan.source, plan.destination);
  if (input.leaveSymlink === false) {
    return { ...plan, moved: true };
  }
  try {
    await symlink(plan.destination, plan.source, "dir");
  } catch (e) {
    // Do not undo over a path another process has created.
    if (!(await stat(plan.source))) await rename(plan.destination, plan.source);
    throw userError("file_link_failed", {
      source: plan.source,
      destination: plan.destination,
    });
  }
  return { ...plan, moved: true };
}

/** Re-link a section whose files already sit at the destination: the old
 * path becomes a compatibility symlink so existing chats keep working. */
export async function linkDirectory(input: {
  source: string;
  destination: string;
}) {
  const source = path.resolve(input.source),
    destination = path.resolve(input.destination);
  if (
    !path.isAbsolute(input.source) ||
    !path.isAbsolute(input.destination) ||
    /[\x00-\x1f]/.test(source + destination)
  )
    throw userError("file_paths_not_absolute");
  if (within(destination, source) || within(source, destination))
    throw userError("file_paths_nested", { source, destination });
  if (await stat(source))
    throw userError("file_original_exists", { path: source });
  const dst = await stat(destination);
  if (!dst?.isDirectory() || dst.isSymbolicLink())
    throw userError("file_dest_not_dir", { path: destination });
  if ((await realpath(destination)) !== destination)
    throw userError("file_dest_symlink_parent", { path: destination });
  try {
    await symlink(destination, source, process.platform === "win32" ? "junction" : "dir");
  } catch {
    throw userError("file_link_failed", { source, destination });
  }
  return { source, destination, moved: true };
}

/** True only when `source` is still a compatibility symlink pointing to `destination`. */
export async function checkCompatibilityLink(input: {
  source: string;
  destination: string;
}): Promise<{ isLink: boolean }> {
  if (
    !path.isAbsolute(input.source) ||
    !path.isAbsolute(input.destination) ||
    /[\x00-\x1f]/.test(input.source + input.destination)
  ) {
    return { isLink: false };
  }
  const source = path.resolve(input.source);
  const destination = path.resolve(input.destination);
  const src = await stat(source);
  if (!src?.isSymbolicLink()) return { isLink: false };
  const dst = await stat(destination);
  if (!dst?.isDirectory() || dst.isSymbolicLink()) return { isLink: false };
  try {
    const rawTarget = await readlink(source);
    const resolvedTarget = path.resolve(path.dirname(source), rawTarget);
    return { isLink: resolvedTarget === destination };
  } catch {
    return { isLink: false };
  }
}

/** Safely removes only a verified compatibility symlink pointing to `destination`. */
export async function unlinkCompatibilityLink(input: {
  source: string;
  destination: string;
}): Promise<{ removed: boolean }> {
  if (
    !path.isAbsolute(input.source) ||
    !path.isAbsolute(input.destination) ||
    /[\x00-\x1f]/.test(input.source + input.destination)
  ) {
    throw userError("file_paths_not_absolute");
  }
  const source = path.resolve(input.source);
  const destination = path.resolve(input.destination);
  const { isLink } = await checkCompatibilityLink({ source, destination });
  if (!isLink) {
    throw userError("file_not_compat_link", { source, destination });
  }
  await unlink(source);
  return { removed: true };
}
