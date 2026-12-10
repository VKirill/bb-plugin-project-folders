import { useState } from "react";
import { Glyph, rowDecoration } from "../../../../appearance";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import type { MachineLook } from "../models/appearance";

export function MachineHeading({
  name,
  connected,
  closed,
  unread,
  hidden = false,
  look,
  onToggle,
  onStyle,
  onConfigure,
  onToggleHidden,
}: {
  name: string;
  connected: boolean;
  closed: boolean;
  unread: boolean;
  hidden?: boolean;
  look: MachineLook;
  onToggle: () => void;
  onStyle: () => void;
  onConfigure: () => void;
  onToggleHidden: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const row = rowDecoration(look);
  const glyphClass =
    look.icon === "icon:Zap"
      ? connected
        ? "pf-bolt-live"
        : "pf-bolt-offline"
      : !connected
        ? "pf-bolt-offline"
        : undefined;
  return (
    <div
      className={"pf-heading pf-machine-heading" + row.className}
      style={row.style}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(true);
      }}
    >
      <button
        type="button"
        className={"pf-label pf-machine-label" + (unread ? " pf-unread" : "")}
        aria-expanded={!closed}
        onClick={onToggle}
      >
        <Icon
          className="pf-chevron"
          name={closed ? "ChevronRight" : "ChevronDown"}
        />
        <Glyph {...look} className={glyphClass} />
        <span>{name}</span>
      </button>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="pf-icon"
            aria-label={`${t("Оформление")}: ${name}`}
          >
            <Icon name="MoreHorizontal" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onStyle}>
            <Icon name="SlidersHorizontal" />
            {t("Оформление")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onConfigure}>
            <Icon name="Settings" />
            {t("Настройка")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onToggleHidden}>
            <Icon name={hidden ? "Eye" : "EyeOff"} />
            {hidden ? t("Показать в дереве") : t("Скрыть из дерева")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
