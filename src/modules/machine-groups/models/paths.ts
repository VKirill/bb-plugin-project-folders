function machineSeparator(base: string) {
  return base.includes("\\") && !base.includes("/") ? "\\" : "/";
}

export function folderPrefix(base: string): string {
  const sep = machineSeparator(base);
  return base.endsWith(sep) ? base : base + sep;
}

export function joinMachinePath(base: string, leaf: string): string {
  const cleanLeaf = leaf.replace(/^[/\\]+|[/\\]+$/g, "").trim();
  if (!base) return cleanLeaf;
  const sep = machineSeparator(base);
  const trimmedBase = base.replace(/[/\\]+$/, "");
  if (!cleanLeaf) return trimmedBase || sep;
  return `${trimmedBase}${sep}${cleanLeaf}`;
}

export function pathBasename(folderPath: string, fallback: string): string {
  const trimmed = folderPath.replace(/[/\\]+$/, "");
  const parts = trimmed.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] || fallback;
}
