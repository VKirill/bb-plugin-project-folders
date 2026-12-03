import path from "node:path";

/**
 * Cross-OS path helpers for server-side code manipulating paths on remote hosts.
 * A BB server running on Windows may manage macOS/Linux hosts (`/work/...`),
 * and a Linux/macOS Hub may manage Windows hosts (`C:\work\...`).
 * Always pick `path.win32` vs `path.posix` from the target path itself,
 * never from `process.platform`.
 */
export const isWindowsPath = (p: string): boolean =>
  /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\");

export const pathFor = (p: string) =>
  isWindowsPath(p) ? path.win32 : path.posix;

export const sepFor = (p: string): string => pathFor(p).sep;

export const isAbsoluteRemote = (p: string): boolean =>
  isWindowsPath(p) ? path.win32.isAbsolute(p) : path.posix.isAbsolute(p);

export const resolveRemote = (base: string, ...segments: string[]): string =>
  pathFor(base).resolve(base, ...segments);

export const joinRemote = (base: string, ...segments: string[]): string =>
  pathFor(base).join(base, ...segments);

export const dirnameRemote = (p: string): string => pathFor(p).dirname(p);

export const basenameRemote = (p: string): string => pathFor(p).basename(p);

export const relativeRemote = (from: string, to: string): string =>
  pathFor(from).relative(from, to);

export const normalizeRemote = (p: string): string => pathFor(p).normalize(p);

export const rootOfRemote = (p: string): string => pathFor(p).parse(p).root;

/**
 * Windows matches folder names ignoring case and accepts either separator;
 * POSIX paths are case-sensitive and only use `/`. The comparison key of a
 * Windows path therefore goes through `win32.normalize` (which also folds
 * `/` into `\`) and case folding; a POSIX path is its own key.
 */
const windowsKey = (p: string): string => {
  let key = path.win32.normalize(p).toUpperCase();
  // `C:\work\` and `C:\work` are one folder; a drive or share root keeps its slash.
  if (key.length > 3 && key.endsWith("\\")) key = key.slice(0, -1);
  return key;
};

/** The same folder whatever the spelling, when both paths are on one OS. */
export const sameRemotePath = (a: string, b: string): boolean => {
  const wa = isWindowsPath(a);
  if (wa !== isWindowsPath(b)) return false;
  return wa ? windowsKey(a) === windowsKey(b) : a === b;
};

/** Strict containment, byte-exact: what relocation matching relies on. */
export const withinRemote = (p: string, root: string): boolean => {
  const sep = sepFor(root);
  return p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);
};

/**
 * The same containment, but two Windows paths match by normalized components.
 * Only for guards that decide whether files may be deleted and which policy
 * applies — relocation keeps the strict matcher, whose match is also a literal
 * prefix, so rewriting `destination + p.slice(source.length)` stays correct.
 */
export const withinRemoteNormalized = (p: string, root: string): boolean => {
  if (sameRemotePath(p, root)) return true;
  if (isWindowsPath(p) && isWindowsPath(root)) {
    const key = windowsKey(p),
      base = windowsKey(root);
    return key.startsWith(base.endsWith("\\") ? base : base + "\\");
  }
  return withinRemote(p, root);
};

/** Folder names BB keeps for itself; a section may neither sit in nor use them. */
const RESERVED_COMPONENTS = [".bb", ".git"];

/** Windows matches folder names ignoring case, so `.BB` is `.bb` there. */
export const isReservedComponent = (name: string, windows: boolean): boolean =>
  RESERVED_COMPONENTS.includes(windows ? name.toLowerCase() : name);

/** `.bb` or `.git` anywhere in a path, spelled the way its OS would match it. */
export const hasReservedComponentRemote = (p: string): boolean => {
  const windows = isWindowsPath(p);
  return p
    .split(windows ? /[\\/]/ : "/")
    .some((s) => isReservedComponent(s, windows));
};
