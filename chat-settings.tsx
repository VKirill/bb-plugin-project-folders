import { MessageTimeSettings } from "./src/modules/message-time";
import {
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "./components/ui/dropdown-menu";
import { useMemo } from "react";
import { experimental_useRpcQuery } from "@get-bb/plugin-sdk/app";
import { Icon } from "./components/ui/icon";
import { t } from "./i18n";
import { usePrefs } from "./prefs-store";
import type { Prefs } from "./preferences";
import { treeReadRpc } from "./src/modules/tree-data/contract";
import { hasRuntimeMember } from "./src/shared/ui/runtime";
import { SettingRow, SettingsGroup, Switch } from "./settings-ui";
import { useChatSettings } from "./chat-settings-hook";

export { useChatSettings } from "./chat-settings-hook";

type ChatList = Prefs["chatList"];

function NumberInput({
  id,
  value,
  min,
  max,
  step = 1,
  integer = true,
  disabled,
  onCommit,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  disabled?: boolean;
  onCommit: (value: number) => void;
}) {
  return (
    <input
      id={id}
      className="pf-sinput pf-sinput-number"
      type="number"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      defaultValue={value}
      key={value}
      onBlur={(e) => {
        const next = Number(e.target.value);
        if (
          Number.isFinite(next) &&
          (!integer || Number.isInteger(next)) &&
          next >= min &&
          next <= max
        ) {
          if (next !== value) onCommit(next);
        } else e.target.value = String(value);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

export function ChatSettings() {
  const { prefs, savePrefs } = usePrefs();
  const settings = prefs.chatList;
  const update = (patch: Partial<ChatList>) =>
    void savePrefs({ ...prefs, chatList: { ...settings, ...patch } }).catch(
      () => undefined,
    );
  const view = (patch: Partial<Prefs["view"]>) =>
    void savePrefs({ ...prefs, view: { ...prefs.view, ...patch } }).catch(
      () => undefined,
    );
  return (
    <>
      <SettingsGroup
        title={t("Порядок чатов")}
        hint={t(
          "Закреплённые чаты всегда сверху. Для отдельного раздела порядок и число чатов меняются в его «Оформлении».",
        )}
      >
        <SettingRow
          label={t("Стиль отображения чатов")}
          hint={t(
            "В варианте с иконкой провайдер остаётся у названия, а справа показываются статус и заполненность контекста. В покое справа остаётся меню.",
          )}
          htmlFor="pf-set-thread-display"
        >
          <select
            id="pf-set-thread-display"
            className="pf-sinput"
            value={settings.threadDisplay}
            onChange={(e) =>
              update({
                threadDisplay: e.target.value as ChatList["threadDisplay"],
              })
            }
          >
            <option value="classic">{t("Обычный")}</option>
            <option value="provider-status">{t("Провайдер и статус")}</option>
            <option value="provider-status-icon">
              {t("Провайдер, статус и контекст")}
            </option>
          </select>
        </SettingRow>
        <SettingRow
          label={t("Показывать метаданные чата")}
          hint={t(
            "Строка под названием чата: статус PR, ветка и значки других плагинов BB.",
          )}
          htmlFor="pf-set-row-metadata"
        >
          <Switch
            id="pf-set-row-metadata"
            label={t("Показывать метаданные чата")}
            checked={settings.showRowMetadata}
            onChange={(showRowMetadata) => update({ showRowMetadata })}
          />
        </SettingRow>
        <SettingRow
          label={t("Поднимать разделы с активными чатами")}
          hint={t(
            "Раздел с непрочитанным ответом поднимается выше всех. Дальше идут разделы, где идёт работа, затем по свежести. Выключено — ручной порядок.",
          )}
          htmlFor="pf-set-section-sort"
        >
          <Switch
            id="pf-set-section-sort"
            label={t("Поднимать разделы с активными чатами")}
            checked={settings.sortSectionsByActivity}
            onChange={(sortSectionsByActivity) =>
              update({ sortSectionsByActivity })
            }
          />
        </SettingRow>
        <SettingRow label={t("Сортировка чатов")} htmlFor="pf-set-sort">
          <select
            id="pf-set-sort"
            className="pf-sinput"
            value={settings.sort}
            onChange={(e) =>
              update({ sort: e.target.value as ChatList["sort"] })
            }
          >
            <option value="activity">{t("По активности")}</option>
            <option value="title">{t("По алфавиту")}</option>
            <option value="created">{t("Сначала новые")}</option>
          </select>
        </SettingRow>
        <SettingRow
          label={t("Чатов в каждом разделе")}
          hint={t("Остальные открываются кнопкой «Показать все».")}
          htmlFor="pf-set-limit"
        >
          <NumberInput
            id="pf-set-limit"
            value={settings.limit}
            min={1}
            max={100}
            onCommit={(limit) => update({ limit })}
          />
        </SettingRow>
        <SettingRow
          label={t("Скрывать чаты без обращения, часов")}
          hint={t(
            "Чаты, к которым не заходили дольше этого времени, прячутся под «Показать все». Ноль — не скрывать по сроку. Закреплённые, непрочитанные и работающие чаты остаются.",
          )}
          htmlFor="pf-set-idle"
        >
          <NumberInput
            id="pf-set-idle"
            value={settings.hideIdleHours}
            min={0}
            max={720}
            step={1}
            onCommit={(hideIdleHours) => update({ hideIdleHours })}
          />
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title={t("Сворачивание разделов")}>
        <SettingRow
          label={t("Сворачивать неактивные разделы автоматически")}
          hint={t(
            "Раздел открыт, пока в нём работает агент или открыт чат. Свёрнутый вручную раздел остаётся свёрнутым.",
          )}
          htmlFor="pf-set-collapse"
        >
          <Switch
            id="pf-set-collapse"
            label={t("Сворачивать неактивные разделы автоматически")}
            checked={settings.autoCollapseInactive}
            onChange={(autoCollapseInactive) =>
              update({ autoCollapseInactive })
            }
          />
        </SettingRow>
        <SettingRow
          label={
            settings.inactiveUnit === "days"
              ? t("Сворачивать разделы без активности, дней")
              : t("Сворачивать разделы без активности, часов")
          }
          htmlFor="pf-set-hours"
          disabled={!settings.autoCollapseInactive}
        >
          <span className="pf-srow-pair">
            <NumberInput
              id="pf-set-hours"
              value={
                settings.inactiveUnit === "days"
                  ? settings.inactiveHours / 24
                  : settings.inactiveHours
              }
              min={settings.inactiveUnit === "days" ? 1 : 0.25}
              max={settings.inactiveUnit === "days" ? 30 : 720}
              step={settings.inactiveUnit === "days" ? 1 : 0.25}
              integer={settings.inactiveUnit === "days"}
              disabled={!settings.autoCollapseInactive}
              onCommit={(value) =>
                update({
                  inactiveHours:
                    settings.inactiveUnit === "days" ? value * 24 : value,
                })
              }
            />
            <select
              className="pf-sinput"
              aria-label={t("Единицы времени неактивности")}
              disabled={!settings.autoCollapseInactive}
              value={settings.inactiveUnit}
              onChange={(e) => {
                const inactiveUnit = e.target.value as ChatList["inactiveUnit"];
                if (inactiveUnit === settings.inactiveUnit) return;
                if (inactiveUnit === "days") {
                  const days = Math.min(
                    30,
                    Math.max(1, Math.round(settings.inactiveHours / 24) || 1),
                  );
                  update({ inactiveUnit, inactiveHours: days * 24 });
                  return;
                }
                update({ inactiveUnit });
              }}
            >
              <option value="hours">{t("Часы")}</option>
              <option value="days">{t("Дни")}</option>
            </select>
          </span>
        </SettingRow>
        <SettingRow
          label={t("Скрывать разделы без активности, дней")}
          hint={t(
            "Разделы без новых событий в чатах дольше этого срока прячутся под кнопку «Показать разделы». Ноль — не скрывать по сроку. Разделы с открытым, закреплённым, непрочитанным или работающим чатом остаются.",
          )}
          htmlFor="pf-set-hide-inactive-sections"
        >
          <NumberInput
            id="pf-set-hide-inactive-sections"
            value={settings.hideInactiveSectionDays}
            min={0}
            max={365}
            step={1}
            onCommit={(hideInactiveSectionDays) =>
              update({ hideInactiveSectionDays })
            }
          />
        </SettingRow>
        <SettingRow
          label={t("Минимум разделов на виду")}
          hint={t(
            "Сколько последних использованных разделов и групп оставлять видимыми на каждом уровне, даже если они неактивны. Ноль — скрывать все неактивные.",
          )}
          htmlFor="pf-set-min-visible-sections"
          disabled={settings.hideInactiveSectionDays === 0}
        >
          <NumberInput
            id="pf-set-min-visible-sections"
            value={settings.minVisibleSections}
            min={0}
            max={100}
            step={1}
            disabled={settings.hideInactiveSectionDays === 0}
            onCommit={(minVisibleSections) => update({ minVisibleSections })}
          />
        </SettingRow>
        <SettingRow
          label={t("Разделов на виду в проекте")}
          hint={t(
            "Сколько разделов показывать на каждом уровне до кнопки «Показать разделы». Ноль — показывать все.",
          )}
          htmlFor="pf-set-section-limit"
        >
          <NumberInput
            id="pf-set-section-limit"
            value={settings.sectionLimit}
            min={0}
            max={100}
            step={1}
            onCommit={(sectionLimit) => update({ sectionLimit })}
          />
        </SettingRow>
      </SettingsGroup>
      <MessageTimeSettings
        value={prefs.view.messageTime}
        save={(messageTime) => view({ messageTime })}
      />
      <SettingsGroup
        title={t("Вид дерева")}
        hint={t("Настройки общие для всех устройств.")}
      >
        <SettingRow
          label={t("Общие файловые вкладки проекта")}
          hint={t("В боковой панели видны файлы, открытые в других чатах этого проекта. Если закрыть вкладку в одном чате, она закроется во всех чатах проекта, кроме архивных.")}
          htmlFor="pf-sharedFiles"
        >
          <Switch id="pf-sharedFiles" label={t("Общие файловые вкладки проекта")} checked={prefs.view.sharedFiles === true} onChange={value => view({ sharedFiles: value })} />
        </SettingRow>
        <SettingRow
          label={t("Показывать переключатель вида в панели")}
          hint={t(
            "Добавляет вверху боковой панели быстрые кнопки переключения между деревом проектов, устройствами и списком последних чатов.",
          )}
          htmlFor="pf-set-view-switcher"
        >
          <Switch
            id="pf-set-view-switcher"
            label={t("Показывать переключатель вида в панели")}
            checked={prefs.view.showViewSwitcher}
            onChange={(showViewSwitcher) =>
              view(
                showViewSwitcher
                  ? { showViewSwitcher }
                  : { showViewSwitcher: false, sidebarMode: "tree" },
              )
            }
          />
        </SettingRow>
        <SettingRow label={t("Запоминать настройки черновика в «Новом чате» bb")} hint={t("Модель, уровень мышления и скорость на этом устройстве. bb может применить их и к следующим чатам.")} htmlFor="pf-nativeDraftSettings">
          <Switch id="pf-nativeDraftSettings" label={t("Запоминать настройки черновика в «Новом чате» bb")} checked={prefs.view.nativeDraftSettings === true} onChange={value => view({ nativeDraftSettings: value })} />
        </SettingRow>
        <SettingRow
          label={t("Группировать проекты по машинам")}
          hint={t(
            "Показывать проекты в сайдбаре под заголовками их устройств. Проект с копиями на нескольких машинах отображается на каждой со своими чатами и разделами.",
          )}
          htmlFor="pf-set-group-machine"
        >
          <Switch
            id="pf-set-group-machine"
            label={t("Группировать проекты по машинам")}
            checked={prefs.view.groupByMachine}
            onChange={(groupByMachine) => view({ groupByMachine })}
          />
        </SettingRow>
        <SettingRow label={t("Создавать чат в окне поверх текущего")} hint={t("Создавайте чаты из дерева и панели управления без перехода. Для общего черновика выберите «Новый чат в окне».")} htmlFor="pf-composePopup">
          <Switch id="pf-composePopup" label={t("Создавать чат в окне поверх текущего")} checked={prefs.view.composePopup === true} onChange={value => view({ composePopup: value })} />
        </SettingRow>
        <SettingRow label={t("Плотность списка")} htmlFor="pf-set-density">
          <select
            id="pf-set-density"
            className="pf-sinput"
            value={prefs.view.density}
            onChange={(e) =>
              view({ density: e.target.value as Prefs["view"]["density"] })
            }
          >
            <option value="comfortable">{t("Обычная")}</option>
            <option value="compact">{t("Компактная")}</option>
          </select>
        </SettingRow>
        <SettingRow
          label={t("Отступ вложенных разделов, px")}
          htmlFor="pf-set-indent"
        >
          <NumberInput
            id="pf-set-indent"
            value={prefs.view.indent}
            min={0}
            max={32}
            onCommit={(indent) => view({ indent })}
          />
        </SettingRow>
        <SettingRow
          label={t("Выделять жирным разделы с непрочитанными чатами")}
          htmlFor="pf-set-bold"
        >
          <Switch
            id="pf-set-bold"
            label={t("Выделять жирным разделы с непрочитанными чатами")}
            checked={settings.boldUnread}
            onChange={(boldUnread) => update({ boldUnread })}
          />
        </SettingRow>
        <SettingRow
          label={t("Показывать скрытые проекты и разделы")}
          htmlFor="pf-set-show-hidden"
        >
          <Switch
            id="pf-set-show-hidden"
            label={t("Показывать скрытые проекты и разделы")}
            checked={prefs.view.showHidden}
            onChange={(showHidden) => view({ showHidden })}
          />
        </SettingRow>
        <HiddenList />
      </SettingsGroup>
    </>
  );
}

export function ChatSortMenu() {
  const [settings, update] = useChatSettings();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Icon name="Sort" />
        {t("Сортировка чатов")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={settings.sort}
          onValueChange={(sort) => update({ sort: sort as ChatList["sort"] })}
        >
          <DropdownMenuRadioItem value="activity">
            {t("По активности")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="title">
            {t("По алфавиту")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="created">
            {t("Сначала новые")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function SectionSortMenu() {
  const [settings, update] = useChatSettings();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Icon name="ArrowUpDown" />
        {t("Сортировка разделов")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup
          value={settings.sortSectionsByActivity ? "activity" : "manual"}
          onValueChange={(value) =>
            update({ sortSectionsByActivity: value === "activity" })
          }
        >
          <DropdownMenuRadioItem value="activity">
            {t("Активные сверху")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="manual">
            {t("Ручной порядок")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** What is hidden from the tree, by name, each with a way back. */
function HiddenList() {
  const { items, saveItem } = usePrefs();
  const keys = Object.keys(items).filter((key) => items[key]?.hidden);
  const listQuery = hasRuntimeMember("experimental_useRpcQuery")
    ? experimental_useRpcQuery({
        contract: treeReadRpc,
        method: "list",
        input: null,
        enabled: keys.length > 0,
      })
    : { data: undefined };
  const names = useMemo(() => {
    const d = listQuery.data;
    if (!d) return {} as Record<string, string>;
    const projects = new Map(d.roots.map((r) => [r.projectId, r.name]));
    const out: Record<string, string> = {};
    for (const m of d.machines ?? []) out[`m:${m.id}`] = m.name;
    for (const r of d.roots) out[`p:${r.projectId}`] = r.name;
    for (const f of d.folders)
      out[`f:${f.id}`] = `${projects.get(f.projectId) ?? ""} / ${f.name}`;
    return out;
  }, [listQuery.data]);
  const loaded = keys.length === 0 || listQuery.data !== undefined;
  const visibleKeys = loaded
    ? keys.filter((key) => Object.hasOwn(names, key))
    : keys;
  return (
    <div className="pf-hidden-list" data-testid="pf-hidden-list">
      <div className="pf-hidden-title">{t("Скрытые проекты и разделы")}</div>
      {visibleKeys.length === 0 ? (
        <p className="pf-hidden-empty">{t("Ничего не скрыто")}</p>
      ) : (
        <ul className="pf-hidden-items">
          {visibleKeys.map((key) => {
            const label = names[key] ?? key;
            return (
              <li key={key} className="pf-hidden-row">
                <span className="pf-hidden-name" title={label}>
                  {label}
                </span>
                <button
                  type="button"
                  className="pf-hidden-show"
                  onClick={() =>
                    void saveItem(key, { ...items[key], hidden: undefined }).catch(
                      () => undefined,
                    )
                  }
                >
                  <Icon name="Eye" />
                  <span>{t("Показать в дереве")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
