import { createElement, useCallback, useEffect, useRef } from "react";
import {
  experimental_useSidebarThreads,
  type PluginSidebarThreadsState,
} from "@get-bb/plugin-sdk/app";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import { pfDebug } from "../../../shared/ui/debug-log";

const MAX_FETCH_ALL_PAGES = 50;

export interface ThreadPagesResult extends PluginSidebarThreadsState {
  readonly isPaginated: boolean;
  readonly hasMorePages: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchNextPageError: boolean;
  fetchNextPage(reason: string): Promise<void>;
  fetchAllPages(reason: string): Promise<void>;
}

export function useThreadPages(): ThreadPagesResult {
  const state = experimental_useSidebarThreads({
    experimental_paginateActive: true,
  });
  const pageRef = useRef(state.experimental_page);
  pageRef.current = state.experimental_page;

  const page = state.experimental_page;
  const isPaginated = Boolean(page);
  const hasMorePages = Boolean(page?.hasNextPage);
  const isFetchingNextPage = Boolean(page?.isFetchingNextPage);
  const isFetchNextPageError = Boolean(page?.isFetchNextPageError);

  const fetchNextPage = useCallback(async (reason: string) => {
    const current = pageRef.current;
    if (!current || !current.hasNextPage || current.isFetchingNextPage) return;
    pfDebug("paging", "fetch", { reason });
    try {
      await current.fetchNextPage();
    } catch {
      // Host records isFetchNextPageError on the page state.
    }
  }, []);

  const fetchAllPages = useCallback(async (reason: string) => {
    for (let step = 0; step < MAX_FETCH_ALL_PAGES; step++) {
      const current = pageRef.current;
      if (
        !current ||
        !current.hasNextPage ||
        current.isFetchNextPageError
      ) {
        break;
      }
      pfDebug("paging", "fetch", { reason });
      try {
        await current.fetchNextPage();
      } catch {
        break;
      }
      // Wait a microtask so state updates from the host can propagate to pageRef.
      await Promise.resolve();
      if (pageRef.current === current && !pageRef.current.hasNextPage) break;
    }
  }, []);

  return {
    ...state,
    isPaginated,
    hasMorePages,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
    fetchAllPages,
  };
}

export function PaginationSentinel({
  scrollElement,
  hasMorePages,
  isFetchingNextPage,
  isFetchNextPageError,
  onFetchNextPage,
}: {
  scrollElement: HTMLElement | null | undefined;
  hasMorePages: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onFetchNextPage: (reason: string) => void;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      !hasMorePages ||
      isFetchingNextPage ||
      isFetchNextPageError ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const target = sentinelRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onFetchNextPage("sentinel");
        }
      },
      {
        root: scrollElement ?? null,
        rootMargin: "160px 0px",
      },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [
    hasMorePages,
    isFetchingNextPage,
    isFetchNextPageError,
    onFetchNextPage,
    scrollElement,
  ]);

  if (!hasMorePages && !isFetchingNextPage && !isFetchNextPageError) {
    return null;
  }

  return createElement(
    "div",
    { ref: sentinelRef, className: "pf-paging-sentinel" },
    isFetchNextPageError
      ? createElement(
          "button",
          {
            type: "button",
            className: "pf-show-more pf-paging-retry",
            onClick: () => onFetchNextPage("retry"),
          },
          createElement(Icon, { name: "RotateCcw" }),
          t("Повторить загрузку чатов"),
        )
      : isFetchingNextPage
        ? createElement("span", { className: "pf-paging-loading" }, t("Загрузка…"))
        : null,
  );
}
