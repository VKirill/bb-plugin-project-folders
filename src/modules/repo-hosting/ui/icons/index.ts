import { GithubIcon, GitlabIcon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";

const Bitbucket: IconSvgElement = [
  ["path", { d: "M3.27 3H20.73C21.35 3 21.82 3.55 21.72 4.16L19.18 20.16C19.1 20.64 18.69 21 18.2 21H5.8C5.31 21 4.9 20.64 4.82 20.16L2.28 4.16C2.18 3.55 2.65 3 3.27 3Z", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: "1.5", key: "0" }],
  ["path", { d: "M9 8.5H15L14.1 14.5H9.9L9 8.5Z", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: "1.5", key: "1" }],
];
const Gitea: IconSvgElement = [["path", { d: "M4 8h13l-1 9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3L4 8Zm13 2h2a2 2 0 0 1 0 4h-2M3 5h15M9 10v5m4-5v5M7 3v2m7-2v2", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", key: "0" }]];
export const gitProviderIcons = { Github: GithubIcon, Gitlab: GitlabIcon, Bitbucket, Gitea };
