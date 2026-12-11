import { useEffect, useMemo, useState, type MouseEvent } from "react";
import {
  ThreadTitle,
  experimental_useSidebarThreads,
  useBbNavigate,
  useSdk,
  type ExperimentalSidebarFooterDisclosureProps,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { direction, t, useLanguage } from "../../../../i18n";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import { useTreeWithThreads } from "../../tree-data";
import {
  attentionThreads,
  formatRelativeTime,
  threadLocationLabel,
  unreadThreadsToClear,
  type AttentionKind,
} from "../models/attention";

const STATUS_LABEL_KEY: Record<
  AttentionKind,
  "Ждёт ответа" | "Ошибка" | "Готово"
> = {
  ask: "Ждёт ответа",
  error: "Ошибка",
  done: "Готово",
};

function threadAccessibleTitle(thread: PluginSidebarThread): string {
  return (
    thread.displayTitle ||
    thread.title ||
    thread.titleFallback ||
    t("Без названия")
  );
}

// On phones the sidebar is a drawer over the chat; tapping its backdrop closes it.
function closeMobileDrawer(): void {
  document
    .querySelector<HTMLElement>('[data-sidebar-mobile-backdrop][data-state="open"]')
    ?.click();
}

export default function AttentionTray({
  dismiss,
}: ExperimentalSidebarFooterDisclosureProps) {
  const lang = useLanguage();
  const { threads, projects } = experimental_useSidebarThreads();
  const { data } = useTreeWithThreads(threads);
  const navigate = useBbNavigate();
  const sdk = useSdk();
  const [marking, setMarking] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const items = useMemo(() => attentionThreads(threads), [threads]);
  const unread = useMemo(() => unreadThreadsToClear(threads), [threads]);
  const projectNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const root of data.roots) map.set(root.projectId, root.name);
    for (const project of projects) {
      if (!map.has(project.id)) {
        map.set(
          project.id,
          project.isPersonal ? t("Без проекта") : project.name,
        );
      }
    }
    return map;
  }, [data.roots, projects, lang]);

  const readAll = async () => {
    if (marking || unread.length === 0) return;
    setMarking(true);
    try {
      await Promise.allSettled(
        unread.map((thread) => sdk.threads.markRead({ threadId: thread.id })),
      );
    } finally {
      setMarking(false);
    }
  };

  const openThread = (
    event: MouseEvent<HTMLAnchorElement | HTMLButtonElement>,
    threadId: string,
  ) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigate.toThread(threadId);
    dismiss();
    closeMobileDrawer();
  };

  return (
    <div
      className="pf pf-attn-tray"
      data-bb-ru-skip=""
      data-bb-russian-skip=""
      dir={direction()}
    >
      <div className="pf-attn-head">
        <span className="pf-attn-heading">{t("Требуют внимания")}</span>
        {unread.length > 0 ? (
          <button
            type="button"
            className="pf-attn-readall"
            disabled={marking}
            onClick={() => void readAll()}
          >
            {t("Прочитать всё")}
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="pf-attn-empty">{t("Сейчас ничего не требует внимания.")}</p>
      ) : (
        <ul className="pf-attn-list" role="list">
          {items.map(({ thread, kind }) => {
            const statusLabel = t(STATUS_LABEL_KEY[kind]);
            const location = threadLocationLabel(thread, {
              projects: projectNames,
              folders: data.folders,
              bindings: data.bindings,
              places: data.places,
            });
            const relTime = formatRelativeTime(
              thread.latestAttentionAt || thread.updatedAt,
              lang,
              now,
            );
            const meta = [statusLabel, location, relTime]
              .filter(Boolean)
              .join(" · ");
            const accessibleName = `${threadAccessibleTitle(thread)} — ${statusLabel}`;

            const content = (
              <>
                <span className="pf-attn-dot" aria-hidden="true" />
                <span className="pf-attn-body">
                  <span className="pf-attn-title">
                    {typeof thread.displayTitle === "string" &&
                    hasRuntimeMember("ThreadTitle") ? (
                      <ThreadTitle threadId={thread.id} />
                    ) : (
                      threadAccessibleTitle(thread)
                    )}
                  </span>
                  <span className="pf-attn-meta">{meta}</span>
                </span>
              </>
            );

            return (
              <li key={thread.id}>
                {thread.href ? (
                  <a
                    className="pf-attn-row"
                    href={thread.href}
                    data-kind={kind}
                    aria-label={accessibleName}
                    onClick={(event) => openThread(event, thread.id)}
                  >
                    {content}
                  </a>
                ) : (
                  <button
                    type="button"
                    className="pf-attn-row"
                    data-kind={kind}
                    aria-label={accessibleName}
                    onClick={(event) => openThread(event, thread.id)}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
