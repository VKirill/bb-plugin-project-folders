import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";
import { t } from "../../../../i18n";
import { usePrefs } from "../../../../prefs-store";
import { SettingsGroup } from "../../../../settings-ui";
import { errorText } from "../../../../error-text";
import { IconPicker, folderIcon } from "../../../../appearance";
import { Icon } from "../../../../components/ui/icon";
import { CustomGitProviderIcon, isCustomGitProviderIcon } from "./icons";
import { repoHostsSchema, type RepoHost as Host } from "../index";
import { readRepoIcon } from "./repo-icon-upload";

export function RepoHostingSettings() {
  const { prefs, loaded, savePrefs } = usePrefs();
  const id = useId();
  const [hosts, setHosts] = useState<Host[]>(prefs.projects.repoHosts);
  const saved = useRef(JSON.stringify(prefs.projects.repoHosts));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [picking, setPicking] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [iconModes, setIconModes] = useState<Record<number, "builtin" | "upload">>({});
  const [aliasDrafts, setAliasDrafts] = useState<Record<number, string>>({});
  useEffect(() => {
    const next = prefs.projects.repoHosts;
    const signature = JSON.stringify(next);
    if (!loaded || busy || saved.current === signature) return;
    saved.current = signature;
    setHosts(next);
    setAliasDrafts({});
    setIconModes({});
    setPicking(null);
    setActive((index) => Math.min(index, Math.max(0, next.length - 1)));
  }, [busy, loaded, prefs.projects.repoHosts]);
  const update = (index: number, patch: Partial<Host>) => {
    setHosts((all) => all.map((host, i) => i === index ? { ...host, ...patch } : host));
    setError("");
  };
  const upload = async (target: Host, file: File) => {
    setUploading(true);
    setError("");
    try {
      const icon = await readRepoIcon(file);
      setHosts((all) => all.map((entry) => entry === target ? { ...entry, icon } : entry));
      setPicking(null);
    } catch {
      setError(t("Выберите корректный SVG или PNG размером не более 20 КБ. SVG не должен содержать скрипты или внешние ресурсы."));
    } finally {
      setUploading(false);
    }
  };
  const save = async () => {
    if (!loaded || busy || uploading) return;
    const parsed = repoHostsSchema.safeParse(hosts.map((entry, index) => ({
      ...entry,
      aliases: (aliasDrafts[index] ?? entry.aliases.join(",")).split(",").map((alias) => alias.trim()).filter(Boolean),
      host: entry.host.trim(),
      webUrl: entry.webUrl.trim(),
      icon: entry.icon.trim(),
    })));
    if (!parsed.success) {
      const index = parsed.error.issues[0]?.path[0];
      if (typeof index === "number") setActive(index);
      setError(t("Укажите корректные адреса и не повторяйте SSH-имена. Один веб-адрес должен иметь один тип сервиса."));
      return;
    }
    const clean = parsed.data;
    setBusy(true);
    setError("");
    try {
      await savePrefs({ ...prefs, projects: { ...prefs.projects, repoHosts: clean } });
      setHosts(clean);
      setAliasDrafts({});
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return <SettingsGroup title={t("Git-хостинги")} hint={t("Добавьте адрес сервера или SSH-псевдоним и веб-адрес. GitHub, GitLab.com и Bitbucket поддерживаются автоматически.")}>
    <fieldset className="space-y-4" disabled={!loaded || busy || uploading}>
      <div className="pf-repo-host-tabs">
        <div className="pf-tabs" role="tablist" aria-label={t("Git-хостинги")}>
          {hosts.map((host, index) => <button key={index} id={`${id}-repo-host-tab-${index}`} type="button" role="tab" aria-selected={active === index} aria-controls={`${id}-repo-host-panel-${index}`} tabIndex={active === index ? 0 : -1} className={"pf-tab" + (active === index ? " pf-selected" : "")} onClick={() => { setActive(index); setPicking(null); }} onKeyDown={(event) => {
            let next = index;
            if (event.key === "ArrowRight") next = (index + 1) % hosts.length;
            else if (event.key === "ArrowLeft") next = (index + hosts.length - 1) % hosts.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = hosts.length - 1;
            else return;
            event.preventDefault(); setActive(next); setPicking(null);
            document.getElementById(`${id}-repo-host-tab-${next}`)?.focus();
          }}>{host.name || `${t("Свой сервис")} ${index + 1}`}</button>)}
        </div>
        <Button type="button" variant="outline" size="icon" className="pf-repo-host-add" aria-label={t("Добавить хостинг")} disabled={hosts.length >= 50} onClick={() => { setHosts((all) => [...all, { name: "", host: "", aliases: [], webUrl: "", provider: "custom", icon: "GitBranch" }]); setActive(hosts.length); setPicking(null); }}><span aria-hidden="true">+</span></Button>
      </div>
      {hosts.map((host, index) => {
        if (index !== active) return null;
        const isImage = host.icon.startsWith("data:image/") || host.icon.startsWith("https://");
        const iconMode = iconModes[index] ?? (isImage ? "upload" : "builtin");
        return <fieldset key={index} id={`${id}-repo-host-panel-${index}`} role="tabpanel" aria-labelledby={`${id}-repo-host-tab-${index}`} className="space-y-2 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">{host.name || `${t("Свой сервис")} ${index + 1}`}</legend>
        <label className="block text-sm">{t("Название")}<Input value={host.name} onChange={(e) => update(index, { name: e.target.value })} /></label>
        <label className="block text-sm">{t("Адрес или SSH-псевдоним")}<Input value={host.host} placeholder="git.example.com" onChange={(e) => update(index, { host: e.target.value })} /></label>
        <label className="block text-sm">{t("Дополнительные SSH-псевдонимы")}<Input value={aliasDrafts[index] ?? host.aliases.join(", ")} placeholder="gitea" onChange={(e) => { setAliasDrafts((all) => ({ ...all, [index]: e.target.value })); setError(""); }} /></label>
        <label className="block text-sm">{t("Веб-адрес")}<Input value={host.webUrl} placeholder="https://git.example.com" onChange={(e) => update(index, { webUrl: e.target.value })} /></label>
        <label className="block text-sm">{t("Тип сервиса")}
          <select className="pf-repo-service-select" value={host.provider} onChange={(e) => update(index, { provider: e.target.value as Host["provider"] })}>
            {["github", "gitlab", "bitbucket", "gitea", "custom"].map((v) => <option value={v} key={v}>{v === "custom" ? t("Свой сервис") : v === "gitea" ? "Gitea" : v === "github" ? "GitHub" : v === "gitlab" ? "GitLab" : "Bitbucket"}</option>)}
          </select>
        </label>
        <div className="space-y-2">
          <div className="text-sm">{t("Иконка")}</div>
          <div className="pf-repo-icon-controls">
          <div className="pf-repo-icon-modes" role="radiogroup" aria-label={t("Иконка")}>
            <label className="pf-repo-icon-mode"><input type="radio" name={`repo-icon-mode-${index}`} checked={iconMode === "builtin"} onChange={() => { setIconModes((all) => ({ ...all, [index]: "builtin" })); setPicking(null); }} /><span>{t("Выбрать")}</span></label>
            <label className="pf-repo-icon-mode"><input type="radio" name={`repo-icon-mode-${index}`} checked={iconMode === "upload"} onChange={() => { setIconModes((all) => ({ ...all, [index]: "upload" })); setPicking(null); }} /><span>{t("Загрузить свою")}</span></label>
          </div>
          {iconMode === "builtin" ? <>
          <button type="button" className="pf-icon-button pf-repo-icon-choose" aria-label={t("Выбрать иконку")} title={t("Выбрать иконку")} aria-expanded={picking === index} onClick={() => setPicking(picking === index ? null : index)}>
            {isImage
              ? <img src={host.icon} alt="" className="size-4 object-contain" referrerPolicy="no-referrer" />
              : (() => {
                  const iconName = folderIcon(host.icon) ?? host.icon;
                  return isCustomGitProviderIcon(iconName)
                    ? <CustomGitProviderIcon name={iconName} />
                    : <Icon name={iconName} />;
                })()}
          </button>
          </> : <>
          {isImage && <img src={host.icon} alt={t("Текущая иконка")} className="size-6 object-contain" referrerPolicy="no-referrer" />}
          <div className="pf-repo-upload">
            <label className="pf-repo-upload-button">
            <span>{t("Выбрать файл…")}</span>
            <input className="pf-repo-upload-input" aria-label={t("Загрузить значок SVG или PNG")} type="file" accept=".svg,.png,image/svg+xml,image/png" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file && !busy && !uploading) void upload(host, file);
            }} />
            </label>
            <span className="pf-repo-upload-hint">SVG, PNG · 20 KB</span>
          </div>
          </>}
          </div>
          {iconMode === "builtin" && picking === index && <IconPicker value={`icon:${host.icon}`} showEmoji={false} onChange={(icon) => { update(index, { icon: icon.slice(5) }); setPicking(null); }} />}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => { setHosts((all) => all.filter((_, i) => i !== index)); setActive(Math.max(0, Math.min(index, hosts.length - 2))); setAliasDrafts((all) => Object.fromEntries(Object.entries(all).filter(([i]) => Number(i) !== index).map(([i, value]) => [Number(i) > index ? Number(i) - 1 : Number(i), value]))); setIconModes({}); setPicking(null); }}>{t("Удалить из списка")}</Button>
      </fieldset>})}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={!loaded || busy || uploading} onClick={() => void save()}>{t("Сохранить хостинги")}</Button>
      </div>
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    </fieldset>
  </SettingsGroup>;
}
