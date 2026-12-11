import {
  experimental_useSidebarThreads,
  type ExperimentalBadge,
} from "@get-bb/plugin-sdk/app";
import { t, useLanguage } from "../../../../i18n";
import { attentionBadge } from "../models/attention";

/**
 * Lightweight eager hook passed to BB's `navPanel.experimental_useBadge`.
 * Renders BB's host-drawn numeric badge on the left navigation rail and menu.
 */
export function useAttentionBadge(): ExperimentalBadge | null {
  useLanguage();
  const { threads } = experimental_useSidebarThreads();
  return attentionBadge(threads, (count) =>
    t("Требуют внимания: {n}").replace("{n}", String(count)),
  );
}
