export function isWindowsPath(path: string) {
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(path);
}

export function folderPrefix(base: string): string {
  const windows = isWindowsPath(base);
  if (base.endsWith("/") || (windows && base.endsWith("\\"))) return base;
  return base + (windows && base.includes("\\") ? "\\" : "/");
}

export function joinMachinePath(base: string, leaf: string): string {
  return base ? folderPrefix(base) + leaf : leaf;
}

export function pathBasename(folderPath: string, fallback: string): string {
  if (/^[a-z]:[\\/]*$/i.test(folderPath)) return fallback;
  const separator = isWindowsPath(folderPath) ? /[\\/]/ : "/";
  return folderPath.split(separator).filter(Boolean).at(-1) ?? fallback;
}
