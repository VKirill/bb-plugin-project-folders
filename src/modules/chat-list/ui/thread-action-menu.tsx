import {
  Fragment,
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import {
  experimental_ThreadActionsContextMenu as HostThreadActionsContextMenu,
  experimental_ThreadActionsMenu as HostThreadActionsMenu,
  experimental_useThreadActions,
  type PluginBoundThreadAction,
  type PluginThreadAction,
  type PluginThreadActionEntry,
  type PluginThreadActionsInlineItem,
  type PluginThreadActionsTriggerProps,
} from "@get-bb/plugin-sdk/app";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "../../../../components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import { useIsCompactViewport } from "../../../../components/ui/hooks/use-compact-viewport";
import { Icon } from "../../../../components/ui/icon";
import { t, useLanguage, type Language } from "../../../../i18n";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import {
  localizeThreadActionEntry,
  translateHostMenuText,
} from "../models/thread-action-i18n";

type MenuSurface = "context" | "dropdown";

const CHOICES_CONTENT_CLASS =
  "max-h-[min(24rem,calc(100vh-2rem))] min-w-44 overflow-y-auto";

function bindInlineAction(
  key: string,
  action: PluginThreadAction,
  requestRename: (threadId: string) => void,
): PluginBoundThreadAction {
  return {
    ...action,
    run: async (value?: string) => {
      try {
        await action.run({
          ...(value !== undefined ? { value } : {}),
          requestRename,
        });
      } catch (error) {
        console.error(`thread action "${key}" failed`, error);
      }
    },
  };
}

function groupEntries(
  entries: readonly PluginThreadActionEntry[],
  inline: readonly PluginThreadActionsInlineItem[],
  requestRename: (threadId: string) => void,
): PluginThreadActionEntry[][] {
  const groups = new Map<string, PluginThreadActionEntry[]>();
  const combined: PluginThreadActionEntry[] = [
    ...entries.map(localizeThreadActionEntry),
    ...inline.map((item) => ({
      key: item.key,
      pluginId: "project-folders",
      group: item.group,
      action: bindInlineAction(item.key, item.action, requestRename),
    })),
  ];
  for (const entry of combined) {
    const bucket = groups.get(entry.group);
    if (bucket === undefined) groups.set(entry.group, [entry]);
    else bucket.push(entry);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([, group]) => group);
}

function ActionLabel({ action }: { action: PluginBoundThreadAction }) {
  if (action.detail === undefined) return action.label;
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate">{action.label}</span>
      <span className="truncate text-2xs text-muted-foreground">
        {action.detail}
      </span>
    </span>
  );
}

function SubmenuLabel({ action }: { action: PluginBoundThreadAction }) {
  return (
    <span className="min-w-0 flex-1 truncate">
      {action.label}
      {action.detail === undefined ? null : (
        <span className="sr-only">, {action.detail}</span>
      )}
    </span>
  );
}

function MenuSeparator({ surface }: { surface: MenuSurface }) {
  return surface === "context" ? (
    <ContextMenuSeparator />
  ) : (
    <DropdownMenuSeparator />
  );
}

function ChoiceRows({
  entry,
  surface,
}: {
  entry: PluginThreadActionEntry;
  surface: MenuSurface;
}) {
  const choices = entry.action.choices;
  if (choices === undefined) return null;
  const Item = surface === "context" ? ContextMenuItem : DropdownMenuItem;
  return (
    <>
      {choices.items.map((choice) => (
        <Item
          key={choice.id}
          aria-current={choice.selected ? "true" : undefined}
          className="flex items-center justify-between gap-3"
          disabled={entry.action.disabled === true || choice.disabled === true}
          onSelect={() => {
            if (entry.action.disabled === true) return;
            void entry.action.run(choice.id);
          }}
        >
          {choice.icon !== undefined ? (
            <Icon
              name={choice.icon}
              className="size-4 shrink-0"
              aria-hidden="true"
            />
          ) : null}
          <span className="min-w-0 flex-1 truncate">{choice.label}</span>
          {choice.selected ? (
            <Icon name="Check" className="ml-auto" aria-hidden="true" />
          ) : null}
        </Item>
      ))}
    </>
  );
}

function ChoicesHint({
  entry,
  surface,
}: {
  entry: PluginThreadActionEntry;
  surface: MenuSurface;
}) {
  const hint = entry.action.choices?.hint;
  if (hint === undefined) return null;
  return (
    <>
      <MenuSeparator surface={surface} />
      <div className="max-w-56 px-2 py-1 text-xs text-muted-foreground">
        {hint}
      </div>
    </>
  );
}

function ActionRow({
  entry,
  surface,
  isDrawer,
  onOpenDrawerStep,
}: {
  entry: PluginThreadActionEntry;
  surface: MenuSurface;
  isDrawer: boolean;
  onOpenDrawerStep: (key: string) => void;
}) {
  const { action } = entry;
  if (action.choices === undefined) {
    const Item = surface === "context" ? ContextMenuItem : DropdownMenuItem;
    return (
      <Item
        variant={action.variant}
        disabled={action.disabled}
        onSelect={() => {
          void action.run();
        }}
      >
        <Icon
          name={action.icon}
          className="size-4 shrink-0"
          aria-hidden="true"
        />
        <ActionLabel action={action} />
      </Item>
    );
  }
  if (isDrawer) {
    return (
      <DropdownMenuItem
        disabled={action.disabled}
        onSelect={(event) => {
          event.preventDefault();
          onOpenDrawerStep(entry.key);
        }}
      >
        <Icon
          name={action.icon}
          className="size-4 shrink-0"
          aria-hidden="true"
        />
        <SubmenuLabel action={action} />
        <Icon
          name="ChevronRight"
          className="ml-auto size-4 shrink-0"
          aria-hidden="true"
        />
      </DropdownMenuItem>
    );
  }
  const Sub = surface === "context" ? ContextMenuSub : DropdownMenuSub;
  const SubTrigger =
    surface === "context" ? ContextMenuSubTrigger : DropdownMenuSubTrigger;
  const SubContent =
    surface === "context" ? ContextMenuSubContent : DropdownMenuSubContent;
  return (
    <Sub>
      <SubTrigger disabled={action.disabled}>
        <Icon
          name={action.icon}
          className="size-4 shrink-0"
          aria-hidden="true"
        />
        <SubmenuLabel action={action} />
      </SubTrigger>
      <SubContent
        className={CHOICES_CONTENT_CLASS}
        data-pf-localized-menu="true"
      >
        <ChoiceRows entry={entry} surface={surface} />
        <ChoicesHint entry={entry} surface={surface} />
      </SubContent>
    </Sub>
  );
}

function DrawerStep({
  entry,
  onBack,
}: {
  entry: PluginThreadActionEntry;
  onBack: () => void;
}) {
  return (
    <>
      <DropdownMenuItem
        onSelect={(event) => {
          event.preventDefault();
          onBack();
        }}
      >
        <Icon name="ChevronLeft" aria-hidden="true" />
        {t("Назад")}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>
        {entry.action.choices?.heading ?? entry.action.label}
      </DropdownMenuLabel>
      <ChoiceRows entry={entry} surface="dropdown" />
      <ChoicesHint entry={entry} surface="dropdown" />
    </>
  );
}

function LocalizedSingleMenuItems({
  thread,
  inline,
  requestRename,
  surface,
  isDrawer,
  drawerStep,
  onDrawerStepChange,
}: {
  thread: { id: string };
  inline: readonly PluginThreadActionsInlineItem[];
  requestRename: (threadId: string) => void;
  surface: MenuSurface;
  isDrawer: boolean;
  drawerStep: string | null;
  onDrawerStepChange: (key: string | null) => void;
}) {
  const lang = useLanguage();
  const entries = experimental_useThreadActions(thread, { requestRename });
  const groups = useMemo(
    () => groupEntries(entries, inline, requestRename),
    // Re-localize immediately whenever the plugin language changes.
    [entries, inline, requestRename, lang],
  );

  const stepEntry =
    isDrawer && drawerStep !== null
      ? groups.flat().find((entry) => entry.key === drawerStep)
      : undefined;
  if (stepEntry !== undefined && stepEntry.action.choices !== undefined) {
    return (
      <DrawerStep entry={stepEntry} onBack={() => onDrawerStepChange(null)} />
    );
  }

  return (
    <>
      {groups.map((group, index) => (
        <Fragment key={group[0]?.group ?? index}>
          {index > 0 ? <MenuSeparator surface={surface} /> : null}
          {group.map((entry) => (
            <ActionRow
              key={entry.key}
              entry={entry}
              surface={surface}
              isDrawer={isDrawer}
              onOpenDrawerStep={onDrawerStepChange}
            />
          ))}
        </Fragment>
      ))}
    </>
  );
}

const originalTextByNode = new WeakMap<Text, string>();
const originalTextByElement = new WeakMap<Element, string>();
const originalAriaByElement = new WeakMap<Element, string>();

function localizeHostMenuRoot(root: Element): void {
  // Menus rendered by our own LocalizedSingleMenuItems already emit localized
  // React nodes; only localize host-owned menus (bulk selection & compact).
  if (root.getAttribute("data-pf-localized-menu") === "true") return;
  if (!root.hasAttribute("data-bb-ru-skip")) {
    root.setAttribute("data-bb-ru-skip", "");
  }
  if (!root.hasAttribute("data-bb-russian-skip")) {
    root.setAttribute("data-bb-russian-skip", "");
  }

  const ariaLabel = root.getAttribute("aria-label");
  if (ariaLabel !== null) {
    const baseAria = originalAriaByElement.get(root) ?? ariaLabel;
    if (!originalAriaByElement.has(root)) {
      originalAriaByElement.set(root, baseAria);
    }
    const translatedAria = translateHostMenuText(baseAria);
    if (translatedAria !== null && translatedAria !== ariaLabel) {
      root.setAttribute("aria-label", translatedAria);
    }
  }

  // Pass 1: Leaf elements (no child elements) catch React JSX interpolations
  // split across adjacent Text nodes, e.g. `{describeThreadCount(n)} selected`.
  const elements = Array.from(root.querySelectorAll("*"));
  const localizedLeafElements = new Set<Element>();
  for (const element of elements) {
    if (element.childElementCount > 0) continue;
    const current = element.textContent ?? "";
    if (!current.trim()) continue;
    const base = originalTextByElement.get(element) ?? current;
    const translated = translateHostMenuText(base);
    if (translated !== null) {
      if (!originalTextByElement.has(element)) {
        originalTextByElement.set(element, base);
      }
      if (current !== translated) {
        element.textContent = translated;
      }
      localizedLeafElements.add(element);
    }
  }

  // Pass 2: Individual Text nodes inside mixed elements (e.g. Submenu trigger
  // `Notifications<span class="sr-only">, All activity</span>` or Back button
  // `<Icon />Back`).
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node !== null) {
    const textNode = node as Text;
    const parent = textNode.parentElement;
    if (parent && !localizedLeafElements.has(parent)) {
      const current = textNode.nodeValue ?? "";
      if (current.trim()) {
        const base = originalTextByNode.get(textNode) ?? current;
        const translated = translateHostMenuText(base);
        if (translated !== null) {
          if (!originalTextByNode.has(textNode)) {
            originalTextByNode.set(textNode, base);
          }
          if (current !== translated) {
            textNode.nodeValue = translated;
          }
        }
      }
    }
    node = walker.nextNode();
  }
}

/**
 * Localizes BB's host-owned `experimental_ThreadActionsContextMenu` (used for
 * bulk selections and compact touch long-press drawers) while it is open.
 */
function useHostMenuLocalizer(active: boolean, lang: Language): void {
  useLayoutEffect(() => {
    if (!active || typeof document === "undefined") return;
    const scan = () => {
      const roots = Array.from(
        document.querySelectorAll('[role="menu"], [data-vaul-drawer]'),
      );
      for (const root of roots) localizeHostMenuRoot(root);
    };
    scan();
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      scan();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
    };
  }, [active, lang]);
}

function useDrawerStep(onOpenChange?: (open: boolean) => void) {
  const [drawerStep, setDrawerStep] = useState<string | null>(null);
  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) setDrawerStep(null);
      onOpenChange?.(open);
    },
    [onOpenChange],
  );
  return { drawerStep, setDrawerStep, handleOpenChange };
}

export interface LocalizedThreadActionsMenuProps {
  thread: { id: string };
  inline: readonly PluginThreadActionsInlineItem[];
  requestRename: (threadId: string) => void;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  side?: "bottom" | "left" | "right" | "top";
  align?: "center" | "end" | "start";
  sideOffset?: number;
  trigger: (props: PluginThreadActionsTriggerProps) => ReactNode;
}

/**
 * Localized single-thread `⋯` dropdown menu (drawer on compact viewports) with
 * portaled submenus so glass/blur themes never clip nested menus.
 */
export function LocalizedThreadActionsMenu({
  thread,
  inline,
  requestRename,
  onOpenChange,
  onCloseAutoFocus,
  side,
  align = "end",
  sideOffset,
  trigger,
}: LocalizedThreadActionsMenuProps) {
  const lang = useLanguage();
  const isCompactViewport = useIsCompactViewport();
  const [hostOpen, setHostOpen] = useState(false);
  const hasHook = hasRuntimeMember("experimental_useThreadActions");
  useHostMenuLocalizer(!hasHook && hostOpen, lang);

  const { drawerStep, setDrawerStep, handleOpenChange } =
    useDrawerStep(onOpenChange);

  if (!hasHook) {
    return (
      <HostThreadActionsMenu
        thread={thread}
        inline={inline}
        requestRename={requestRename}
        side={side}
        align={align}
        sideOffset={sideOffset}
        onOpenChange={(open) => {
          setHostOpen(open);
          onOpenChange?.(open);
        }}
        onCloseAutoFocus={onCloseAutoFocus}
        trigger={trigger}
      />
    );
  }

  return (
    <DropdownMenu modal={false} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>{trigger({})}</DropdownMenuTrigger>
      <DropdownMenuContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        mobileTitle={t("Действия чата")}
        data-pf-localized-menu="true"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <LocalizedSingleMenuItems
          thread={thread}
          inline={inline}
          requestRename={requestRename}
          surface="dropdown"
          isDrawer={isCompactViewport}
          drawerStep={drawerStep}
          onDrawerStepChange={setDrawerStep}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface LocalizedThreadActionsContextMenuProps {
  thread: { id: string };
  experimental_bulkThreads?: readonly { id: string }[];
  inline: readonly PluginThreadActionsInlineItem[];
  requestRename: (threadId: string) => void;
  disabled?: boolean;
  dragging?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  children: ReactNode;
}

type DesktopSingleContextMenuProps = Omit<
  LocalizedThreadActionsContextMenuProps,
  "experimental_bulkThreads"
> &
  Omit<
    ComponentPropsWithoutRef<typeof ContextMenuTrigger>,
    "asChild" | "children" | "disabled"
  >;

const DesktopSingleContextMenu = forwardRef<
  HTMLSpanElement,
  DesktopSingleContextMenuProps
>(function DesktopSingleContextMenu(
  {
    thread,
    inline,
    requestRename,
    disabled = false,
    dragging = false,
    onOpenChange,
    onCloseAutoFocus,
    onEscapeKeyDown,
    children,
    ...triggerProps
  },
  ref,
) {
  const [open, setOpen] = useState(false);
  const [closedForDrag, setClosedForDrag] = useState(false);
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;

  if (dragging && open) {
    setOpen(false);
    setClosedForDrag(true);
  } else if (!dragging && closedForDrag) {
    setClosedForDrag(false);
  }

  useEffect(() => {
    if (closedForDrag) openChangeRef.current?.(false);
  }, [closedForDrag]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen && dragging) return;
      setOpen(nextOpen);
      onOpenChange?.(nextOpen);
    },
    [dragging, onOpenChange],
  );

  return (
    <ContextMenu modal={false} open={open} onOpenChange={handleOpenChange}>
      <ContextMenuTrigger
        ref={ref}
        {...triggerProps}
        asChild
        disabled={disabled || dragging}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent
        aria-label={t("Действия чата")}
        data-pf-localized-menu="true"
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={onEscapeKeyDown}
      >
        <LocalizedSingleMenuItems
          thread={thread}
          inline={inline}
          requestRename={requestRename}
          surface="context"
          isDrawer={false}
          drawerStep={null}
          onDrawerStepChange={() => {}}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
});

/**
 * Localized chat row context menu:
 * - Desktop single-thread: renders our Radix `ContextMenu` over
 *   `experimental_useThreadActions` with portaled submenus (immune to theme
 *   `backdrop-filter` + `overflow-hidden` clipping) and 11-language labels.
 * - Bulk selection (2+ chats) or compact touch long-press: delegates to BB's
 *   `experimental_ThreadActionsContextMenu` (preserving bulk actions like Bulk
 *   Reply and native touch long-press) with live 11-language localization.
 */
export function LocalizedThreadActionsContextMenu({
  thread,
  experimental_bulkThreads,
  inline,
  requestRename,
  disabled = false,
  dragging = false,
  onOpenChange,
  onCloseAutoFocus,
  onEscapeKeyDown,
  children,
}: LocalizedThreadActionsContextMenuProps) {
  const lang = useLanguage();
  const isCompactViewport = useIsCompactViewport();
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const isBulk =
    experimental_bulkThreads !== undefined &&
    experimental_bulkThreads.length > 1;
  const useHostMenu =
    isBulk ||
    isCompactViewport ||
    !hasRuntimeMember("experimental_useThreadActions");

  useHostMenuLocalizer(useHostMenu && hostMenuOpen, lang);

  // Nest both shells at stable React tree positions so toggling multi-select
  // never unmounts the row DOM or drops keyboard focus. Only one shell is
  // enabled at a time; a disabled Radix ContextMenuTrigger passes contextmenu
  // events straight through without preventing default.
  return (
    <HostThreadActionsContextMenu
      thread={thread}
      experimental_bulkThreads={experimental_bulkThreads}
      inline={inline}
      requestRename={requestRename}
      disabled={disabled || !useHostMenu}
      dragging={dragging}
      onOpenChange={(open) => {
        setHostMenuOpen(open);
        if (useHostMenu) onOpenChange?.(open);
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      onEscapeKeyDown={onEscapeKeyDown}
    >
      <DesktopSingleContextMenu
        thread={thread}
        inline={inline}
        requestRename={requestRename}
        disabled={disabled || useHostMenu}
        dragging={dragging}
        onOpenChange={(open) => {
          if (!useHostMenu) onOpenChange?.(open);
        }}
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={onEscapeKeyDown}
      >
        {children}
      </DesktopSingleContextMenu>
    </HostThreadActionsContextMenu>
  );
}
