import { createElement, type CSSProperties } from "react";

export const GIT_PROVIDER_ICON_NAMES = [
  "Github",
  "Gitlab",
  "Bitbucket",
  "Gitea",
] as const;

export type CustomGitIconName = "Gitlab" | "Bitbucket" | "Gitea";

const CUSTOM_GIT_ICONS: ReadonlySet<string> = new Set<CustomGitIconName>([
  "Gitlab",
  "Bitbucket",
  "Gitea",
]);

export function isCustomGitProviderIcon(name: string): name is CustomGitIconName {
  return CUSTOM_GIT_ICONS.has(name);
}

export function CustomGitProviderIcon({
  name,
  className,
  style,
}: {
  name: CustomGitIconName;
  className?: string;
  style?: CSSProperties;
}) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    style,
    "aria-hidden": true as const,
    "data-icon": name,
  };
  if (name === "Gitlab") {
    return createElement(
      "svg",
      { ...common, strokeWidth: "1.6" },
      createElement("path", {
        d: "M22.65 14.39L12 22.13 1.35 14.39a.84.84 0 0 1-.3-.94l1.22-3.78 2.44-7.51a.42.42 0 0 1 .82 0l2.44 7.51h8.06l2.44-7.51a.42.42 0 0 1 .82 0l2.44 7.51 1.22 3.78a.84.84 0 0 1-.3.94z",
      }),
    );
  }
  if (name === "Bitbucket") {
    return createElement(
      "svg",
      { ...common, strokeWidth: "1.5" },
      createElement("path", {
        d: "M3.27 3H20.73C21.35 3 21.82 3.55 21.72 4.16L19.18 20.16C19.1 20.64 18.69 21 18.2 21H5.8C5.31 21 4.9 20.64 4.82 20.16L2.28 4.16C2.18 3.55 2.65 3 3.27 3Z",
      }),
      createElement("path", {
        d: "M9 8.5H15L14.1 14.5H9.9L9 8.5Z",
      }),
    );
  }
  return createElement(
    "svg",
    { ...common, strokeWidth: "1.5" },
    createElement("path", {
      d: "M4 8h13l-1 9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3L4 8Zm13 2h2a2 2 0 0 1 0 4h-2M3 5h15M9 10v5m4-5v5M7 3v2m7-2v2",
    }),
  );
}
