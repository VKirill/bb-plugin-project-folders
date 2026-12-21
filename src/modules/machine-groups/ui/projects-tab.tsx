import { useEffect, useState } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import { Glyph } from "../../../../appearance";
import { Button } from "../../../../components/ui/button";
import { Icon } from "../../../../components/ui/icon";
import { Input } from "../../../../components/ui/input";
import { errorText } from "../../../../error-text";
import { t } from "../../../../i18n";
import { usePrefs } from "../../../../prefs-store";
import type { Folder, rpcContract } from "../../../../server";
import { machineGlyphClass, type MachineLook } from "../models/appearance";
import { joinMachinePath, pathBasename } from "../../../shared/paths";
import { groupRootsByMachine, type MachineInfo } from "../models/tree";

export function MachineProjectsTab({
  machine,
  machines,
  allRoots,
  machineName,
  machineLook,
  projectLook,
  onSelectProject,
  onOpenCopies,
  onChanged,
}: {
  machine: MachineInfo;
  machines: readonly MachineInfo[];
  allRoots: readonly Folder[];
  machineName: (hostId: string) => string;
  machineLook: (hostId: string) => MachineLook;
  projectLook: (projectId: string) => MachineLook;
  onSelectProject: (root: Folder) => void;
  onOpenCopies: (root: Folder) => void;
  onChanged: () => void;
}) {
  const rpc = useRpc<typeof rpcContract>();
  const { prefs } = usePrefs();
  const [home, setHome] = useState<{ hostId: string; path: string } | null>(
    null,
  );
  const [paths, setPaths] = useState<Record<string, string>>({});
  const [openHosts, setOpenHosts] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const configuredBase =
    prefs.projects.startingFolders[machine.id] ||
    prefs.projects.startingFolder ||
    "";

  useEffect(() => {
    setPaths({});
    setOpenHosts({});
    setError("");
    setHome(null);
    if (configuredBase || !machine.connected) return;
    let live = true;
    rpc.call("project_browse", { hostId: machine.id }).then(
      (r) => {
        if (live) setHome({ hostId: machine.id, path: r.path });
      },
      (e) => {
        if (live) setError(errorText(e));
      },
    );
    return () => {
      live = false;
    };
  }, [rpc, machine.id, machine.connected, configuredBase]);

  const baseDir =
    configuredBase || (home?.hostId === machine.id ? home.path : "");
  const onThisMachine = allRoots.filter((r) => r.hostId === machine.id);
  const onThisMachineIds = new Set(onThisMachine.map((r) => r.projectId));

  // Projects living on other machines that do not yet have a copy here, grouped by source machine.
  const otherRoots = allRoots.filter((r) => !onThisMachineIds.has(r.projectId));
  const otherByMachine = groupRootsByMachine(
    otherRoots,
    machines,
    prefs.view.machineOrder,
  );

  const suggestedPath = (r: Folder) =>
    baseDir ? joinMachinePath(baseDir, pathBasename(r.path, r.name)) : "";

  const connect = async (r: Folder) => {
    const targetPath = (paths[r.projectId] ?? suggestedPath(r)).trim();
    if (!targetPath) return;
    setBusyId(r.projectId);
    setError("");
    try {
      await rpc.call("copy_add", {
        projectId: r.projectId,
        hostId: machine.id,
        path: targetPath,
      });
      setPaths((old) => {
        const next = { ...old };
        delete next[r.projectId];
        return next;
      });
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="pf-machine-card-projects">
      {onThisMachine.length === 0 ? (
        <p className="pf-agents-empty">
          {t("На этой машине пока нет проектов.")}
        </p>
      ) : (
        <ul className="pf-hidden-items">
          {onThisMachine.map((r) => (
            <li key={`${r.projectId}:${r.hostId}`} className="pf-hidden-row">
              <button
                type="button"
                className="pf-side-label"
                onClick={() => onSelectProject(r)}
              >
                <Glyph {...projectLook(r.projectId)} />
                <span>{r.name}</span>
                <span className="pf-machine-project-path">{r.path}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {otherByMachine.length > 0 && (
        <div className="pf-machine-connect">
          <div className="pf-machine-connect-head">
            <h3>{t("Подключить проекты с других машин")}</h3>
            <p className="pf-agents-hint">
              {t(
                "Привяжите существующий проект с другого устройства: папка создастся при необходимости, и проект сразу появится в дереве этой машины.",
              )}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="pf-machine-connect-groups">
            {otherByMachine.map((srcMachine) => {
              const open = !!openHosts[srcMachine.id];
              const mLook = machineLook(srcMachine.id);
              const glyphClass = machineGlyphClass(
                srcMachine.connected,
                mLook.icon,
              );
              return (
                <div
                  key={srcMachine.id}
                  className="pf-machine-connect-group"
                  data-source-machine-id={srcMachine.id}
                >
                  <button
                    type="button"
                    className="pf-machine-connect-toggle"
                    aria-expanded={open}
                    onClick={() =>
                      setOpenHosts((old) => ({
                        ...old,
                        [srcMachine.id]: !old[srcMachine.id],
                      }))
                    }
                  >
                    <Icon
                      className="pf-chevron"
                      name={open ? "ChevronDown" : "ChevronRight"}
                    />
                    <Glyph {...mLook} className={glyphClass} />
                    <span className="pf-machine-connect-group-name">
                      {machineName(srcMachine.id)}
                    </span>
                    <span className="pf-host-badge">
                      {srcMachine.roots.length}
                    </span>
                  </button>
                  {open && (
                    <ul className="pf-machine-connect-list">
                      {srcMachine.roots.map((r) => {
                        const value = paths[r.projectId] ?? suggestedPath(r);
                        const busy = busyId === r.projectId;
                        return (
                          <li
                            key={`${srcMachine.id}:${r.projectId}`}
                            className="pf-machine-connect-row"
                          >
                            <div className="pf-machine-connect-meta">
                              <Glyph {...projectLook(r.projectId)} />
                              <span className="pf-machine-connect-name">
                                {r.name}
                              </span>
                            </div>
                            <div className="pf-machine-connect-controls">
                              <Input
                                aria-label={`${t("Папка проекта")}: ${r.name}`}
                                value={value}
                                disabled={!machine.connected || busy}
                                onChange={(e) =>
                                  setPaths((old) => ({
                                    ...old,
                                    [r.projectId]: e.target.value,
                                  }))
                                }
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!machine.connected || busy}
                                aria-label={`${t("Выбрать папку")}: ${r.name}`}
                                onClick={() => onOpenCopies(r)}
                              >
                                <Icon name="Folder" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  !machine.connected || busy || !value.trim()
                                }
                                onClick={() => void connect(r)}
                              >
                                {busy ? t("Подключаю…") : t("Подключить")}
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
