export function joinMachinePath(base: string, leaf: string): string {
  const cleanLeaf = leaf.replace(/^[/\\]+|[/\\]+$/g, "").trim();
  if (!base) return cleanLeaf;
  const sep = base.includes("\\") && !base.includes("/") ? "\\" : "/";
  const trimmedBase = base.replace(/[/\\]+$/, "");
  if (!cleanLeaf) return trimmedBase || sep;
  return `${trimmedBase}${sep}${cleanLeaf}`;
}

export function pathBasename(folderPath: string, fallback: string): string {
  const trimmed = folderPath.replace(/[/\\]+$/, "");
  const parts = trimmed.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] || fallback;
}
