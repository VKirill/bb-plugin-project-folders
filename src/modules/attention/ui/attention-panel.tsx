import { useEffect, useMemo, useState, type MouseEvent } from "react";
import {
  ThreadTitle,
  experimental_useSidebarThreads,
  useBbNavigate,
  useSdk,
  type PluginNavPanelProps,
  type PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { Button } from "../../../../components/ui/button";
import { Icon } from "../../../../components/ui/icon";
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

export default function AttentionPanel(_props: PluginNavPanelProps) {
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
  };

  return (
    <div
      className="pf pf-panel pf-attention-panel"
      data-bb-ru-skip=""
      data-bb-russian-skip=""
      dir={direction()}
    >
      <header className="pf-attention-head">
        <div className="pf-attention-title-wrap">
          <h1>{t("Требуют внимания")}</h1>
          {items.length > 0 && (
            <span className="pf-attention-count" aria-hidden="true">
              {items.length}
            </span>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={marking || unread.length === 0}
          onClick={() => void readAll()}
        >
          <Icon name="Check" aria-hidden="true" />
          {t("Прочитать всё")}
        </Button>
      </header>

      {items.length === 0 ? (
        <div className="pf-attention-empty">
          <span className="pf-attention-empty-icon" aria-hidden="true">
            <Icon name="BellDot" />
          </span>
          <p className="pf-attention-empty-title">
            {t("Сейчас ничего не требует внимания.")}
          </p>
          <p className="pf-attention-empty-hint">
            {t(
              "Здесь появятся чаты с вопросом агента, ошибкой или новым ответом.",
            )}
          </p>
        </div>
      ) : (
        <ul className="pf-attention-list" role="list">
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
                <span className="pf-attention-dot" aria-hidden="true" />
                <span className="pf-attention-body">
                  <span className="pf-attention-row-title">
                    {typeof thread.displayTitle === "string" &&
                    hasRuntimeMember("ThreadTitle") ? (
                      <ThreadTitle threadId={thread.id} />
                    ) : (
                      threadAccessibleTitle(thread)
                    )}
                  </span>
                  <span className="pf-attention-row-meta">{meta}</span>
                </span>
                <span className="pf-attention-status-pill" data-kind={kind}>
                  {statusLabel}
                </span>
              </>
            );

            return (
              <li key={thread.id}>
                {thread.href ? (
                  <a
                    className="pf-attention-row"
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
                    className="pf-attention-row"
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
