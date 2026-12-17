import { Button } from "../../../../components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "../../../../components/ui/context-menu";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";

export function SidebarNewProjectButton({
  compact,
  onNewProject,
  onNewProjectGroup,
}: {
  compact: boolean;
  onNewProject: () => void;
  onNewProjectGroup: () => void;
}) {
  const label = t("Новый проект");
  return (
    <ContextMenu>
      {/* asChild keeps this button a direct child of the sidebar for Pokecut. */}
      <ContextMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className={"mb-2 w-full justify-start" + (compact ? "" : " pf-new-project")}
          aria-label={compact ? label : undefined}
          onClick={onNewProject}
        >
          <Icon name="FolderPlus" aria-hidden="true" />
          {!compact && label}
        </Button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={onNewProject}>
          <Icon name="FolderPlus" aria-hidden="true" />
          {label}
        </ContextMenuItem>
        <ContextMenuItem onSelect={onNewProjectGroup}>
          <Icon name="Layers" aria-hidden="true" />
          {t("Новая группа проектов")}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
