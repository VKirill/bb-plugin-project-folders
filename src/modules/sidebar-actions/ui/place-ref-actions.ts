import {
  experimental_copyToClipboard,
  type PluginComposerApi,
} from "@get-bb/plugin-sdk/app";
import { t } from "../../../../i18n";
import type { Folder } from "../../../../server";
import { pfDebug } from "../../../shared/ui/debug-log";
import { showPluginError } from "../../../shared/ui/notify";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import {
  buildPlaceMentionParts,
  placeDisplayLabel,
  placeRefText,
  type PlaceRefTarget,
} from "../models/place-refs";
import { pickActiveComposer } from "./composer-registry";
import { showSidebarNotice } from "./notice-store";

export interface ResolvePlaceRefArgs {
  readonly folder: Folder;
  readonly root: boolean;
  readonly allFolders: readonly Folder[];
  readonly sectionIds: Readonly<Record<string, string>>;
  readonly ensureBbSection: (folderId: string) => Promise<string | null>;
}

export async function resolvePlaceRefTarget(
  args: ResolvePlaceRefArgs,
): Promise<PlaceRefTarget | null> {
  const label = placeDisplayLabel(args.folder, args.root, args.allFolders);
  if (args.root) {
    return {
      kind: "project",
      projectId: args.folder.projectId,
      label,
    };
  }
  const cached = args.sectionIds[args.folder.id];
  if (cached) {
    return {
      kind: "section",
      sectionId: cached,
      label,
    };
  }
  const bbSectionId = await args.ensureBbSection(args.folder.id);
  if (!bbSectionId) {
    showSidebarNotice(t("Разделы BB недоступны в этой версии"));
    return null;
  }
  return {
    kind: "section",
    sectionId: bbSectionId,
    label,
  };
}

async function copyText(text: string): Promise<boolean> {
  if (hasRuntimeMember("experimental_copyToClipboard")) {
    return experimental_copyToClipboard({ text });
  }
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.writeText === "function"
  ) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  return false;
}

export async function copyPlaceRef(
  args: ResolvePlaceRefArgs,
): Promise<boolean> {
  try {
    const target = await resolvePlaceRefTarget(args);
    if (!target) return false;
    const text = placeRefText(target);
    pfDebug("place-ref", "copy", { kind: target.kind });
    const ok = await copyText(text);
    if (ok) {
      showSidebarNotice(t("Скопировано: {text}").replace("{text}", text));
      return true;
    }
    showPluginError(t("Не удалось скопировать в буфер обмена"));
    return false;
  } catch (error) {
    showPluginError(error, "Не удалось скопировать в буфер обмена");
    return false;
  }
}

export function insertPlaceRefIntoComposer(
  composer: PluginComposerApi,
  target: PlaceRefTarget,
): boolean {
  const parts = buildPlaceMentionParts(target);
  try {
    try {
      composer.insert(parts, { at: "cursor" });
    } catch {
      composer.insert(parts, { at: "end" });
    }
    composer.focus();
    return true;
  } catch (error) {
    pfDebug("place-ref", "insert-fallback", {
      kind: target.kind,
      error: error instanceof Error ? error.message : String(error),
    });
    const fallbackText = placeRefText(target);
    try {
      try {
        composer.insert(fallbackText, { at: "cursor" });
      } catch {
        composer.insert(fallbackText, { at: "end" });
      }
      composer.focus();
      return true;
    } catch (fallbackError) {
      showPluginError(fallbackError);
      return false;
    }
  }
}

export async function insertPlaceRef(
  args: ResolvePlaceRefArgs & {
    readonly composer?: PluginComposerApi | null;
  },
): Promise<boolean> {
  const composer = pickActiveComposer(args.composer);
  if (!composer) {
    showSidebarNotice(
      t("Откройте чат или поле ввода, чтобы вставить ссылку"),
    );
    return false;
  }
  try {
    const target = await resolvePlaceRefTarget(args);
    if (!target) return false;
    pfDebug("place-ref", "insert", {
      kind: target.kind,
      composerKey: composer.key,
    });
    return insertPlaceRefIntoComposer(composer, target);
  } catch (error) {
    showPluginError(error);
    return false;
  }
}
