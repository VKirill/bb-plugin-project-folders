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

export const withinRemote = (p: string, root: string): boolean => {
  const sep = sepFor(root);
  return p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);
};
