import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  Content as TooltipContent,
  Portal as TooltipPortal,
  Provider as TooltipProvider,
  Root as Tooltip,
  Trigger as TooltipTrigger,
} from "@radix-ui/react-tooltip";
import { Icon } from "../../../../components/ui/icon";
import { folderIcon } from "../../../../appearance";
import { t } from "../../../../i18n";
import type { Folder } from "../../../../server";

type Provider = NonNullable<Folder["repoProvider"]>;

// Corner badge for a private repo; filled so it stays legible at 8px.
const LockBadgeIcon: IconSvgElement = [
  [
    "path",
    {
      d: "M8 11V8C8 5.79 9.79 4 12 4C14.21 4 16 5.79 16 8V11",
      stroke: "currentColor",
      strokeLinecap: "round",
      strokeWidth: "3",
      key: "0",
    },
  ],
  [
    "rect",
    {
      x: "4.5",
      y: "10.5",
      width: "15",
      height: "11",
      rx: "2.5",
      fill: "currentColor",
      key: "1",
    },
  ],
];

const labels = {
  github: {
    open: () => t("Открыть репозиторий GitHub"),
    openPrivate: () => t("Открыть приватный репозиторий GitHub"),
    private: () => t("Приватный репозиторий GitHub"),
  },
  gitlab: {
    open: () => t("Открыть репозиторий GitLab"),
    openPrivate: () => t("Открыть приватный репозиторий GitLab"),
    private: () => t("Приватный репозиторий GitLab"),
  },
  gitea: {
    open: () => t("Открыть репозиторий Gitea"),
    openPrivate: () => t("Открыть приватный репозиторий Gitea"),
    private: () => t("Приватный репозиторий Gitea"),
  },
  bitbucket: {
    open: () => t("Открыть репозиторий Bitbucket"),
    openPrivate: () => t("Открыть приватный репозиторий Bitbucket"),
    private: () => t("Приватный репозиторий Bitbucket"),
  },
  custom: {
    open: () => t("Открыть репозиторий"),
    openPrivate: () => t("Открыть приватный или недоступный репозиторий"),
    private: () => t("Приватный или недоступный репозиторий"),
  },
} satisfies Record<Provider, Record<string, () => string>>;

function ProviderIcon({ provider, icon }: { provider: Provider; icon?: string | null }) {
  if (icon?.startsWith("https://") || icon?.startsWith("data:image/")) return <img src={icon} alt="" referrerPolicy="no-referrer" className="size-4 object-contain" />;
  const fallback = ({ github: "Github", gitlab: "Gitlab", bitbucket: "Bitbucket", gitea: "Gitea", custom: "GitBranch" } as const)[provider];
  const name = icon && folderIcon(icon) ? icon : fallback;
  const svg = folderIcon(name);
  return svg ? <HugeiconsIcon icon={svg} className={name === "Gitea" ? "pf-repo-gitea-icon" : undefined} /> : <Icon name={name} />;
}

/** Small mark that opens the section's GitHub, GitLab or Bitbucket repo. */
export function RepoLink({ folder }: { folder: Folder }) {
  const url = folder.repoUrl;
  const provider = folder.repoProvider;
  if (!url || !provider) return null;
  const text = labels[provider];
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <a
            className={
              folder.repoPrivate
                ? "pf-icon pf-repo pf-repo-private"
                : "pf-icon pf-repo"
            }
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            data-provider={provider}
            aria-label={
              folder.repoPrivate
                ? t("Открыть приватный или недоступный репозиторий")
                : folder.repoProviderName ? `${t("Открыть репозиторий")}: ${folder.repoProviderName}` : text.open()
            }
            onClick={(event) => event.stopPropagation()}
          >
            <ProviderIcon provider={provider} icon={folder.repoIcon} />
            {folder.repoPrivate && (
              <span className="pf-repo-lock" aria-hidden="true">
                <HugeiconsIcon icon={LockBadgeIcon} />
              </span>
            )}
          </a>
        </TooltipTrigger>
        <TooltipPortal>
          <TooltipContent
            className="pf-tooltip"
            data-bb-russian-skip=""
            side="top"
            sideOffset={6}
            collisionPadding={8}
          >
            {folder.repoPrivate
              ? t("Приватный или недоступный репозиторий")
              : url}
          </TooltipContent>
        </TooltipPortal>
      </Tooltip>
    </TooltipProvider>
  );
}
