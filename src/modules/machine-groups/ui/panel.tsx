import { experimental_useSidebarThreads } from "@get-bb/plugin-sdk/app";
import { Glyph, MachineStyleEditor } from "../../../../appearance";
import { Button } from "../../../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../components/ui/icon";
import { errorText } from "../../../../error-text";
import { ExecutionEditor } from "../../../../execution-ui";
import { t } from "../../../../i18n";
import type { Folder } from "../../../../server";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import { machineGlyphClass, type MachineLook } from "../models/appearance";
import { orderMachines, type MachineInfo } from "../models/tree";
import { useMachineAutoIcons } from "./use-machine-auto-icons";
import { useMachineItems } from "./machine-items";
import { MachineProjectsTab } from "./projects-tab";
import { MachineStartingFolderEditor } from "./starting-folder";

export type MachineTab = "style" | "projects" | "starting-folder" | "execution";

export function MachinePanelCard(props: {
  machine: MachineInfo;
  machines: MachineInfo[];
  roots: Folder[];
  tab: MachineTab;
  onTabChange: (tab: MachineTab) => void;
  projectLook: (id: string) => MachineLook;
  onNewProject: () => void;
  onSelectProject: (root: Folder) => void;
  onOpenCopies: (root: Folder) => void;
  onChanged: () => void;
}) {
  const { machine, tab } = props;
  const { prefs, items, look, isHidden, toggleHidden } = useMachineItems();
  const sidebarThreads = hasRuntimeMember("experimental_useSidebarThreads")
    ? experimental_useSidebarThreads().threads
    : [];
  const applyAutoIcon = useMachineAutoIcons(sidebarThreads);
  const resolvedLook = (hostId: string) =>
    applyAutoIcon(hostId, look(hostId), prefs, items);
  const mLook = resolvedLook(machine.id);
  const hidden = isHidden(machine.id);
  const tabs: readonly [MachineTab, string][] = [
    ["style", t("Стиль")],
    ["projects", t("Проекты")],
    ["starting-folder", t("Начальная папка")],
    ["execution", t("Провайдер")],
  ];
  return (
    <section className="pf-card pf-details" data-testid="pf-machine-card">
      <div className="pf-details-head">
        <div className="pf-details-title">
          <Glyph
            {...mLook}
            fallback="Zap"
            className={machineGlyphClass(machine.connected, mLook.icon)}
          />
          <div>
            <h2>{machine.name}</h2>
            <p className="pf-agents-hint">
              {machine.connected
                ? t("Машина подключена")
                : t("Машина не подключена")}
            </p>
          </div>
        </div>
        <div className="pf-details-actions">
          <Button size="sm" variant="outline" onClick={props.onNewProject}>
            <Icon name="FolderPlus" />
            {t("Новый проект")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => toggleHidden(machine.id)}
          >
            <Icon name={hidden ? "Eye" : "EyeOff"} />
            {hidden ? t("Показать в дереве") : t("Скрыть из дерева")}
          </Button>
        </div>
      </div>
      <div
        className="pf-tabs pf-details-nav pf-tabs-underline"
        role="tablist"
        aria-label={t("Настройки машины")}
      >
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={"pf-tab" + (tab === value ? " pf-selected" : "")}
            onClick={() => props.onTabChange(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "style" && (
        <MachineStyleEditor
          key={machine.id}
          target={{ hostId: machine.id, name: machine.name }}
        />
      )}
      {tab === "projects" && (
        <MachineProjectsTab
          key={machine.id}
          machine={machine}
          machines={props.machines}
          allRoots={props.roots}
          machineName={(hostId) =>
            props.machines.find((m) => m.id === hostId)?.name ?? hostId
          }
          machineLook={resolvedLook}
          projectLook={props.projectLook}
          onSelectProject={props.onSelectProject}
          onOpenCopies={props.onOpenCopies}
          onChanged={props.onChanged}
        />
      )}
      {tab === "starting-folder" && (
        <MachineStartingFolderEditor key={machine.id} hostId={machine.id} />
      )}
      {tab === "execution" && (
        <ExecutionEditor
          key={machine.id}
          scope={{ kind: "machine", hostId: machine.id }}
        />
      )}
    </section>
  );
}

export function MachinePanelList(props: {
  machines: MachineInfo[];
  selectedId: string | null;
  onSelect: (hostId: string) => void;
  onError: (message: string) => void;
}) {
  const { prefs, items, look, isHidden, toggleHidden, saveOrder } = useMachineItems();
  const sidebarThreads = hasRuntimeMember("experimental_useSidebarThreads")
    ? experimental_useSidebarThreads().threads
    : [];
  const applyAutoIcon = useMachineAutoIcons(sidebarThreads);
  const machines = orderMachines(props.machines, prefs.view.machineOrder);
  if (!machines.length) return null;

  const move = (from: number, to: number) => {
    const ids = machines.map((machine) => machine.id);
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    void saveOrder(ids).catch((e) => props.onError(errorText(e)));
  };

  return (
    <>
      <div className="pf-side-heading">{t("Машины")}</div>
      {machines.map((m, idx) => {
        const hidden = isHidden(m.id);
        const mLook = applyAutoIcon(m.id, look(m.id), prefs, items);
        return (
          <div
            key={m.id}
            className={
              "pf-side-row" +
              (props.selectedId === m.id ? " pf-selected" : "") +
              (hidden ? " pf-hidden" : "")
            }
          >
            <button
              type="button"
              className="pf-side-label"
              onClick={() => props.onSelect(m.id)}
            >
              <Glyph
                {...mLook}
                fallback="Zap"
                className={machineGlyphClass(m.connected, mLook.icon)}
              />
              <span>{m.name}</span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="pf-icon"
                  aria-label={t("Действия") + ": " + m.name}
                >
                  <Icon name="MoreHorizontal" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {idx > 0 && (
                  <DropdownMenuItem onSelect={() => move(idx, idx - 1)}>
                    <Icon name="ChevronUp" />
                    {t("Сдвинуть вверх")}
                  </DropdownMenuItem>
                )}
                {idx < machines.length - 1 && (
                  <DropdownMenuItem onSelect={() => move(idx, idx + 1)}>
                    <Icon name="ChevronDown" />
                    {t("Сдвинуть вниз")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => toggleHidden(m.id)}>
                  <Icon name={hidden ? "Eye" : "EyeOff"} />
                  {hidden ? t("Показать в дереве") : t("Скрыть из дерева")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      })}
    </>
  );
}
