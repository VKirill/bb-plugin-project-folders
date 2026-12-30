# Changelog

## 0.26.7 — 2026-12-30

- docs: fix broken internal section links (#58, @Aws-Abdulsattar)

## 0.26.6 — 2026-12-28

- Keep shared file tabs visible when switching chats (#55, @Karatt)

## 0.26.5 — 2026-12-28

- Name new chats from their conversation (#52, @Karatt)

## Unreleased

- Optionally name new chats from their conversation after the first reply (**Settings → Chat names**, off by default), using a saved model. The manual menu action requires a saved model too. Names typed by the user stay, failed attempts stop after three tries with the reason shown, and **Restore previous name** undoes the change. The model prompt is adapted from [bb-plugin-retitle](https://github.com/chug2k/bb-plugin-retitle) by Charles Lee (MIT).

## 0.26.4 — 2026-12-27

- Fix infinite retry loop in background history export for archived chats without a section destination (`srv_chat_not_in_tree` / `srv_chat_no_workspace`), clearing stale `pending_native_exports` entries instead of spinning the BB server event loop at 100% CPU.
- Remove O(N) spread/array allocations and O(N²) bulk enqueue re-arming in `export-queue.ts`.

## 0.26.3 — 2026-12-26

- Share native file tabs across chats in a project (#51, @Karatt)

## 0.26.2 — 2026-12-26

- Add a Windows drive selector to folder pickers (#44, @xsharov)

## 0.26.1 — 2026-12-26

- Remember execution settings for BB’s native new chat draft (#49, @Karatt)

## 0.26.0

- Add an optional **Open new chats in a dialog** mode under **Tree view** that lets you compose and launch a new chat from the sidebar tree or management panel without leaving the current conversation. Drafts persist per project together with their chosen destination, model, reasoning level, service tier, permission mode, and supported Git branch settings (clearing on launch and staying intact on failed sends), and choosing a specific device copy in the section picker keeps that copy over a pinned machine. Thanks to @Karatt for [#48](https://github.com/VKirill/bb-plugin-project-folders/pull/48).

## 0.25.0

- Show compact status icons on collapsed sections, projects, project groups, and machines for failed, queued, waiting, working, unread, unsent-draft, and flagged chats, plus queue status indicators on chat rows. Collapsed rows cap the visible strip to keep narrow titles readable (folding extra statuses into a `+N` counter while keeping the full list in tooltips and accessible labels) and scope rollups strictly to visible projects rendered inside each group or machine. Thanks to @Karatt for [#47](https://github.com/VKirill/bb-plugin-project-folders/pull/47).

## 0.24.0

- Organize sidebar project groups into nested subgroups without moving folders on disk. Subgroups inherit visibility and notification rules unless explicitly overridden, prevent circular nesting, promote child groups when a parent is deleted, and persist across version-2 full backups (while keeping version-1 backups readable). Thanks to @Karatt for [#46](https://github.com/VKirill/bb-plugin-project-folders/pull/46).

## 0.23.0

- Show optional local timestamps above user messages, agent replies, or both. The setting is off by default, supports 12- or 24-hour clocks and optional seconds, and hovering a timestamp shows the full date in the device time zone. Thanks to @Karatt for [#50](https://github.com/VKirill/bb-plugin-project-folders/pull/50).
- Refresh the locked Hono patch release to clear the current low-severity npm audit advisory.

## 0.22.0

- Filter the sidebar by pinned chats, alone or combined with **Unread**, **Working**, and search, without duplicating matching branches. Thanks to @VKirill for [#45](https://github.com/VKirill/bb-plugin-project-folders/pull/45) and to @alexstroganovru for the original contribution in [#42](https://github.com/VKirill/bb-plugin-project-folders/pull/42).
- Refresh locked dependency patches to resolve the npm audit advisories reported during release hygiene.
- Keep BB's local `.bb` scratch data out of the Vitest scan so `npm test` runs only repository tests.

## 0.21.0

- Flag one chat or several for later review. Flagged rows stand out in the sidebar without changing read, pin, or sort state. Flags persist and are included in full backups. Thanks to @tikhomirov for [#41](https://github.com/VKirill/bb-plugin-project-folders/pull/41).

## 0.20.3

- Fix TypeScript checking for the composer slot guard tests without changing plugin behavior. Thanks to @VKirill for [#43](https://github.com/VKirill/bb-plugin-project-folders/pull/43).

## 0.20.2

- The plugin's parts of the New chat composer (the section picker, the section line, the project chip tree, and the "Project section" inputs) now catch their own crashes. A crash hides only that part instead of showing a "plugin project-folders crashed" badge, and its error and stacks go to the plugin log (`bb plugin logs project-folders`), so crashes seen only on a phone can be diagnosed.

## 0.20.0

- Create an empty top-level project group from the **New project** button's right-click menu or from a project's right-click or ellipsis menu. The regular **New project** click is unchanged. Thanks to @lee-to for [#39](https://github.com/VKirill/bb-plugin-project-folders/pull/39).

## 0.19.0

- Turn on **Working** and **Unread** together in Tree, Machines, and Chats to show both sets of chat branches without duplicates. Sidebar search still finds projects, groups, sections, and chats. Thanks to @lee-to for [#38](https://github.com/VKirill/bb-plugin-project-folders/pull/38).

## 0.18.1

- Fix the sidebar search row, status chips, and New project button rendering unstyled on desktop. A merge left the mobile New chat style block unclosed, so these rules only applied on narrow screens inside the composer. A new test keeps every `style.css` block closed.

## 0.18.0

- Search projects, groups, sections, and chat titles as you type in Tree, Machines, and Chats. Search temporarily reveals matching branches without changing saved folds.
- Filter by **Unread** or **Working** while keeping the matching chat's branch in view. Collapse or restore the sidebar in one click, or fold a single branch from its menu.
- Keep BB's default-folded subthreads, per-device groups, mobile menus, and the New chat layout from [#37](https://github.com/VKirill/bb-plugin-project-folders/pull/37). Thanks to @a-slvn for [#35](https://github.com/VKirill/bb-plugin-project-folders/pull/35).

## 0.17.13

- Keep the New chat composer and its bottom controls reachable in short panes, including with a banner open on BB 0.51. Leave room for mention suggestions and let the footer wrap on narrow screens. Thanks to @metallalhemist ([#37](https://github.com/VKirill/bb-plugin-project-folders/pull/37)).

## 0.17.12

- **Root-only chat limits & auto-collapsed subthreads**:
  - Count only top-level (root) chats toward the per-section and per-project display limit so subthreads never push older root threads out of view — whether folded or expanded — and pushed-out roots immediately return once newly created chats attach as subthreads.
  - Keep subthread branches folded by default when threads attach to a parent chat, persisting manually expanded branches in `project-folders:expanded-chats` (while keeping one-shot ancestor unfolding when opening a subthread directly).
  - Show the count of top-level chats on the «Show all» button instead of counting collapsed subthreads.

## 0.17.11

- **Native BB New-chat controls without duplicate header box**:
  - Remove the redundant `pf-compose-target` banner above `<NewThreadComposer>` on the section/group New-chat screen.
  - Show the concise target name (e.g. `PR` or `project-folders`) with its folder/group icon in BB's bottom project chip so narrow mobile screens never clip the actual target name behind the project prefix, while keeping the full `Project / Section / Group` path in the sheet header and tooltip.
  - Seed BB's native `section` environment provider (`environmentProviderId: "section"`) instead of `project-checkout` for sections and section-backed groups, accept and validate `section` in server `spawn`, and restyle `SectionEnvironmentInputs` (`experimental_environmentProviderInputs`) as a compact native-style BB dropdown trigger — replacing the bogus `Unknown checkout` button with the real working section folder.

## 0.17.10

- **Compact, thumb-friendly mobile `…` drawer menu**:
  - Collapse nested submenus (`Sorting`, `Notifications`) on mobile viewports into single-row drill-down entries (`›`) with a `‹ Back` step instead of dumping 11+ options inline.
  - Pair quick creation and `@section:ID` / `@project:ID` actions into compact 2-column tiles, add a clear folder header, and pin **New chat** as a prominent primary button at the bottom of the drawer right under the thumb.
- **Clear New-chat destination & zero chip collision for sections and groups**:
  - Prevent `ComposerProjectChip`, `SectionComposerAction`, and `ComposerSectionBanner` from hijacking the plugin's own New-chat composer (`.pf-native-compose`), fixing the duplicate blank button and wrong project-root checkmark (`BB-service ✓`) when starting a chat in a section or group (such as `PR` inside `project-folders`).
  - Add a visible destination bar above the composer showing the full `Project / Section / Group` path (clickable to switch with the real `✓` checkmark on the selected group/section) plus the working machine and folder path.
  - Also show the picked section immediately in `ComposerSectionBanner` on BB's global New-thread screen.

## 0.17.9

- **BB 0.52 Plugin Guide alignment & second wave of startup/mobile speedups**:
  - **Single-language on-demand RPC delivery (`i18n_bundle`) with browser cache**: removes all 10 non-Russian UI locales (~3.2 MB) and the 11-language error catalog (~545 KB) from frontend `lazyChunkUrls` so BB's post-startup preloader never downloads unused languages; Russian downloads 0 KB of UI translations, and other languages fetch only their single active dictionary and cache it locally.
  - **Trimmed entry JS bundle (~316 KB → ~204 KB on hub)**: extracted `useChatSettings`, `Glyph`, `rowDecoration`, `useFolderLook`, and `folderIcon` into lightweight modules, broke remaining barrel leaks (`drop-rules.ts`, `repo-link.tsx`), and lazy-loaded Project Group dialogs, Machine Appearance dialog, and New-thread composer controls with module-scope `experimental_lazy`.
  - **Eliminated duplicate `list` RPCs and polling on New thread**: migrated `ComposerProjectChip`, `ComposerSectionBanner`, `SectionComposerAction`, `SectionEnvironmentInputs`, and `HiddenList` onto shared `experimental_useRpcQuery`, and replaced the 1-second `sessionStorage` polling interval in `ComposerSectionBanner` with reactive `useComposer().selection`.
  - **Plugin-ID scoped storage & zero-RPC header labels**: keyed `localStorage` caches via `experimental_usePluginId()` and let `ThreadSectionLabel` derive known section breadcrumbs from the already-loaded sidebar tree cache before falling back to `thread_section` RPC.

## 0.17.8

- **Eliminate hub event-loop freeze in `list` RPC on large workspaces**:
  - Replace O(N×M) per-environment and per-folder SQLite table scans in `computeBindings` and `buildPayload` with a single-pass in-memory index (2 SQLite queries total instead of 10,000+ on 5,000+ environments).
  - Avoid invalidating the warm `list` RAM cache during routine background chat exports and ignored non-exportable chat sweeps unless a visible export error is actually added or cleared.

## 0.17.7

- **Drastically faster startup & mobile sidebar load** using native BB APIs only:
  - **Lazy-load non-Russian locales and the 11-language error catalog on demand** (plus direct module imports removing barrel leaks), shrinking the initial client entry JS bundle by ~6× locally (~9× on BB hub) while keeping boot navigation/menu titles localized across all 11 languages.
  - **Warm server-side `list` RAM cache with single-flight deduplication and stale-while-revalidate refresh** (`createTreeListCache`): parallelizes `environments`/`projects`/`hosts` fetches, moves periodic BB section sync and SQLite cleanup off the hot `list` path, pre-warms at plugin startup, sequences `thread.created` environment observation ahead of forced section sync, and eliminates full-tree invalidation storms on `thread.active`.
  - **Instant client sidebar hydration from scoped `localStorage` snapshots** (`snapshot-cache`): renders the last known folder hierarchy, project groups, and appearance immediately on cold open while live `list` and `prefs_get` revalidate in the background, isolated per BB server/origin with live project filtering, strict entry validation, 7-day expiry, deferred idle writes, and write protection while preferences are unconfirmed.

## 0.17.6

- Add **Copy `@section:ID` / `@project:ID`** and **Insert into current chat** actions to the right-click / `…` menu of every section, group, and project in the sidebar, plus **drag-and-drop** of any section, group, or project onto any open chat or new-thread composer (including split panes) using native BB mentions and `useComposer()` (`list` now exposes mirrored `sec_*` IDs and `section_bb_id` creates one on demand if missing).

## 0.17.5

- Add **Minimum visible sections per level** (`minVisibleSections`, default `5`, range `0–100`) under **Chat list** settings so inactivity-based hiding (`hideInactiveSectionDays`) never folds every section, subsection, or group down to zero: when active siblings fall below the floor, the most recently active inactive items stay visible in their natural order (capped by `sectionLimit` when set; `0` restores hiding all inactive items).

## 0.17.4

- Use status-colored rings around the provider icon (`.pf-provider-status-ring`) for all active chat states in **Provider and status** (`provider-status`) mode: spinning blue arc while working, solid amber ring when waiting for input, solid red ring on failure, solid green ring for unread replies, and a clean icon without a ring when idle.

## 0.17.3

- Orbit the animated working spinner ring directly around the provider icon (`.pf-provider-spinner-ring`) in **Provider and status** (`provider-status`) mode instead of taking extra space beside the title, keeping the provider glyph centered inside the spinning accent ring across narrow, wide, and compact rows (honoring `prefers-reduced-motion: reduce`).

## 0.17.2

- Show an animated `Spinner` icon for running sessions in **Provider and status** (`provider-status`) mode too: replace the static blue dot on narrow desktop sidebars and compact/mobile rows with a spinning accent icon beside the title, and include a spinning icon inside the **Working** pill on wide rows (honoring `prefers-reduced-motion: reduce`).

## 0.17.1

- Replace the static bullet (`●`) next to running chats in the default (`classic`) chat-list style with an animated `Spinner` icon colored with the theme's working-status accent (honoring `prefers-reduced-motion: reduce`), covering runtime turns as well as active workflows, background agents, background commands, and plan mode while keeping `◉` for sessions waiting on input.

## 0.17.0

- Add **top-level project groups** above projects (e.g., Work, Clients, Personal) with collapsible headers in both the sidebar tree and management page, custom icon/color/fill styling, hide/show toggles, drag-and-drop project assignment, hierarchical notification cascading to member projects, full backup/restore support, CLI commands (`project-group-create|rename|delete|assign`), and 11-language localization.
- Add **clean folder moves without symlinks** (`leaveSymlink: false` option in Move Project, Change Section Path, and `move-section --no-symlink`) plus a **Links left after folder moves** card on the management page to batch-migrate active chats onto the new path (`update_environment_directory`) and safely remove leftover compatibility symlinks.
- Refresh BB Marketplace listing metadata (`bbMarketplace` primary/secondary categories, search tags, `bb.description`, and `PLUGIN_OVERVIEW.md`) for self-service crawler updates.
- Replace legacy screenshots with six cohesive 16:9 showcase visuals (`chat-list.webp`, `appearance.webp`, `agents-rules.webp`, `batch-workflow.webp`, `section-archive.webp`, `language.webp`) and update `README.md` and `README.ru.md` with full `v0.17` feature coverage.

## 0.16.1

- Move **Needs attention** from a full-page left-rail `navPanel` to BB's native sidebar-footer dropdown disclosure (`experimental_sidebarFooter`, `kind: "disclosure"`) with a live urgency-colored bell badge (`project-folders/Bell`), opening upward over the current chat without navigating away while showing each chat's **Project / Section** path, relative time, and **Mark all as read**.

## 0.16.0

- Add a native **Needs attention** navigation panel (`BellDot`) with BB's host-drawn numeric badge (`experimental_useBadge`, colored by urgency: critical for errors, warning for waiting on input, neutral for finished unread chats), showing each chat's project and section path, relative timestamp, and a **Mark all as read** button.
- Add **inactive section hiding** under **Chat list** settings: automatically fold sections with no recent chat activity after `N` days (`hideInactiveSectionDays`) and/or beyond a per-level visible count limit (`sectionLimit`) behind an inline **Show sections (N)** / **Hide sections** toggle, while always keeping sections with open, unread, pinned, waiting, or working chats visible.
- Add an opt-in **sidebar view switcher** (**Show view switcher in sidebar**, off by default) for switching between **Tree**, **Machines**, and a flat **Chats** list (30 newest active chats with nested sub-chats and **Show all**, respecting manually hidden projects and sections while keeping all appearance and interaction features). Thanks to @a-slvn ([#22](https://github.com/VKirill/bb-plugin-project-folders/pull/22)).
- Fix **chat auto-archive** so merely opening a chat or clicking **Mark all as read** (which bumps `updatedAt` within 2 s of `lastReadAt`) no longer resets the inactivity timer; real conversation transitions (`latestAttentionAt`, `statusChangedAt`, and non-read `updatedAt`) still keep active chats out of the archive.
- Localize all new controls, panel copy, and hints across all 11 supported languages.

## 0.15.1

- Pin the sidebar branch chevron (`.pf-branch-toggle`) and trailing controls (`.pf-thread-trailing`) to the vertical center of the chat's first line (`--pf-thread-first-line`) so they stay aligned with the provider icon and chat title even when PR badges or extra metadata lines appear underneath.

## 0.15.0

- Add **hierarchical notifications** for projects, sections, and groups: pick **Same as default / Same as parent**, **All activity**, **Only when input is needed**, or **Muted** directly from any project, section, or group menu in the sidebar and management page.
  - Cascading updates existing and newly created chats (and chats moved, filed, or reparented) through BB's built-in `push-notifications` plugin while strictly preserving lower-level section/group overrides and manual per-chat notification settings.
  - Display a subtle muted-bell indicator beside silenced projects, sections, and groups (both own and inherited), and automatically hide notification controls when `push-notifications` is inactive.
  - Preserve stored notification rules when resetting folder appearance, and localize all new notification strings across all 11 supported languages.
- Fix plugin-registered asset icons (such as `push-notifications/ringing` and `push-notifications/off`, which render as `[data-icon-root]` spans rather than `<svg>`) displaying at `24×24px` instead of `16×16px` inside context menus, dropdown menus, and buttons.

## 0.14.1

- Fix nested submenus in chat context and ellipsis menus (**Notifications**, **Notify parent**, **Move to section**) being clipped under themes that apply `backdrop-filter` to menus (such as Pokecut): portal `ContextMenuSubContent` and `DropdownMenuSubContent` to `document.body` at `z-[70]` and allow overflow on host-owned bulk menus while a submenu is open.
- Localize all native BB core and built-in plugin chat menu items, submenu choices, details, hints, and bulk selection actions across all 11 supported languages (`ru`, `en`, `es`, `fr`, `de`, `pt`, `zh`, `ja`, `ko`, `hi`, `ar`), leaving third-party plugin items and user section names untouched, and re-render chat row menus immediately when switching language.

## 0.14.0

- Require **BB 0.51.0+** (`engines.bb >= 0.51.0`, `engines.bbPluginSdk >= 0.6.216`) and upgrade `@get-bb/plugin-sdk` to `0.6.255` with soft runtime feature detection for BB 0.52 capabilities.
- Render all plugin icons through BB's native `experimental_Icon` and remove `@hugeicons/core-free-icons` and `@hugeicons/react` from runtime dependencies.
- Replace deprecated composer, sidebar action, and `alert()` APIs with `useComposer()`, `useSdk().threads`, `experimental_useThreadRequests()`, and `experimental_showErrorToast()`.
- Batch context-usage reads through `experimental_useRpcKeyedQuery` (`thread_context_usage_many`) + `threads.experimental_headState` (replacing per-row 3 s polling), migrate tree/prefs reads to `experimental_useRpcQuery` with server invalidation (`bb.rpc.experimental_invalidate`), and lazy-load the management page, settings, and dialogs via `experimental_lazy`.
- Add BB-standard sidebar multi-select (`Shift + click` for ranges, `Shift + Cmd/Ctrl + click` to toggle, `Cmd/Ctrl + click` preserved for splits, `Escape` / outside click to clear), pointer-based drag-and-drop for 1 or N selected chats into sections with handoff to BB's split/mention drag outside the sidebar, and native `experimental_ThreadActionsContextMenu` / `experimental_ThreadActionsMenu` with bulk actions, **Copy `@thread:ID`**, and **Insert into current chat**.
- Add native BB row indicators across all three row styles (`<ThreadTitle>`, `experimental_ThreadRowMetadata` enabled by default with a Chat list toggle, draft dot, other plugins' row status, Cmd shortcut pills, split mini-maps, and collapsed-section split rollups), automatic OS/device-type machine icons with user overrides, windowed row rendering for large lists (`experimental_scrollElement`), and feature-tested pagination (`experimental_page`).
- Upgrade the **Project section** environment provider to contract v2 (`apiVersion: 2`, `availability`, `locate`, `restore`, warm worktrees, and `additionalPaths[].replaces`), add the `thread.delete_finalize` hook and native `.bb-thread` export (restorable via `bb thread import`) beside JSON history pages, and support server-run `bb harness` chats (`experimental_workEnvironmentIds`).

## 0.13.1

- Allow filtering and `onlyHere` binding of non-required BB built-in skills (`bb-plugin-authoring`, `publish-a-plugin`, `skill-creator`, `*-provider`, `thread-list`, etc.) while keeping every built-in BB plugin, `bb-cli`, and pinned plugin skills locked in every session.

## 0.13.0

- Optionally group the sidebar by device and set per-device appearance, chat sorting and limits, starting folders, and launch defaults. New chats use the settings of the device that will run them. New groups stay on the selected project copy. Thanks to @metallalhemist ([#31](https://github.com/VKirill/bb-plugin-project-folders/pull/31)).

## 0.12.1

- Fix new chats from a section when a Git worktree is selected. BB creates a project worktree on the section’s device and files the chat under the section. An existing worktree must match the section’s folder, and worktree chats cannot start during a pending section archive. Thanks to @tikhomirov ([#30](https://github.com/VKirill/bb-plugin-project-folders/pull/30)).

## 0.12.0

- Add **Git hosting services**: link repositories from the sidebar, configure self-hosted Git services and SSH aliases, and choose or upload SVG/PNG icons. Use the only named remote when there is no `origin`, and keep the optional visibility check restricted to direct remotes on supported public services. Thanks to @tikhomirov ([#28](https://github.com/VKirill/bb-plugin-project-folders/pull/28), continued in [#29](https://github.com/VKirill/bb-plugin-project-folders/pull/29)).

## 0.11.1

- Keep the plugin's selected language when a BB-wide Russian translator is active, and translate the pinned-chat cache settings in all supported languages. Thanks to @tikhomirov ([#27](https://github.com/VKirill/bb-plugin-project-folders/pull/27)).

## 0.11.0

- Add **Provider, status, and context** to the sidebar. Provider icons stay beside chat titles, and a context ring appears when BB supplies usage data for the chat. Folded branches still show statuses for hidden chats without mixing their usage with the parent’s. The open chat keeps its menu button on phones. Thanks to @tikhomirov ([#25](https://github.com/VKirill/bb-plugin-project-folders/pull/25)).

## 0.10.3

- Make the tree denser and line it up. Each level now steps 12 px instead of 19 px. A chat's arrow, its guide line and its icon sit in the same columns as the arrow, guide and icon of a section, so the vertical lines run under the arrows. The default indent setting is now 1 px; if you never changed it, the old 8 px moves to the new default. Any other indent you chose stays. Phones keep their 8 px step.

## 0.10.2

- Restore the indent of nested chats. Since 0.10.1 a child chat without its own children lost its branch column, so its icon sat left of its parent's and expanded branches looked like a flat list. Every row of a nested list keeps the column again, and chats on one level line up. The rest of the compact tree from 0.10.1 stays.

## 0.10.1

- Give chat titles more room with a tighter project and section tree. Nested chats without children no longer reserve a branch button, and Classic rows keep only running and input-needed dots. The configured indentation is still measured in pixels. Thanks to @tikhomirov in [#24](https://github.com/VKirill/bb-plugin-project-folders/pull/24).

## 0.10.0

- Add a **Working folders** tab on BB versions that support native project folders (BB 0.51.0 and later). The plugin still supports older BB versions without this tab. Thanks to @tikhomirov in [#23](https://github.com/VKirill/bb-plugin-project-folders/pull/23).

## 0.9.1

- Preserve pre-existing native BB thread sections (`bb.sdk.threadSections` and `thread.sectionId`) on plugin install by non-destructively importing active sections as folderless groups inside each project and under “No project” / rootless projects, keeping nested subthreads under their parents and respecting later user moves, renames, and deletions.
- Mirror plugin sections, groups, renames, reparents, removals, and chat placements back into native BB thread sections (using nested breadcrumbs such as `Billing / Stripe` and project-prefixed names on cross-project collisions) so disabling or uninstalling the plugin keeps the user's projects, folders, sections, and chat organization intact in BB's built-in sidebar.

## 0.9.0

- Add the optional **Provider and status icon** chat display style for narrow sidebars. It replaces the provider logo with one status icon when active, and folded branches keep their hidden-chat count and show the highest-priority status. Thanks to @iQwaz ([#21](https://github.com/VKirill/bb-plugin-project-folders/pull/21)).

## 0.8.24

- Shorten the marketplace overview to 3,741 characters: the marketplace drops overviews longer than 4,000 characters, so the corrected Windows requirements never reached the listing. Custom rules are described as written to AGENTS.md and an existing CLAUDE.md. A test now guards the length limit.

## 0.8.23

- Correct the marketplace overview requirements: connected Windows devices are supported, sections accept full Windows paths even when BB runs on Linux or macOS, and removing a Windows section from the tree keeps its files. Permanent deletion and moving of Windows section folders remain unavailable; the READMEs now note the move limitation too.

## 0.8.22

- Correct the Russian README: connected Windows devices support full section paths even when the BB server runs on Linux or macOS. Removing a Windows section from the tree keeps its files; permanent folder deletion remains unavailable. Thanks to @VKirill ([#20](https://github.com/VKirill/bb-plugin-project-folders/pull/20)).

## 0.8.21

- Match Windows workspaces to their section session-context rules and project-bound skills, independently of the hub OS. Thanks to @iQwaz ([#19](https://github.com/VKirill/bb-plugin-project-folders/pull/19)).
- Keep permanent deletion of Windows section folders disabled. Removing the section from the tree still keeps its files.

## 0.8.20

- Fixed  when resetting icon or color to inherited/none in Style tab or Appearance dialog by stripping  keys before sending  and  RPC payloads.

## 0.8.19

- Updated bundled `skills/project-folders/SKILL.md` and added `references/appearance-and-gitignore.md` documenting the inline Style tab, native BB Hugeicons catalog, valid `fill` values (`none|badge|stripe|row`), cascading color hierarchy RPCs, and standardized `.gitignore` automation.

## 0.8.18

- **Inline Style tab (`Стиль`) in project, section, and group details**: set custom icons, emoji, custom hex colors, row fill, and cascade inheritance directly alongside Rules / Provider / Session Context tabs.

## 0.8.17

- Added  to the default standardized  template.

## 0.8.16

- **Standardized `.gitignore` automation**: new **`.gitignore` template** settings screen with independent toggles for creating `.gitignore` on new projects and new sections, a safe managed block (`# bb-project-folders:gitignore:start/end`) modeled on `github/gitignore` plus BB/AI-agent folders (`.bb/`, `.repowise/`, `.gitnexus/`, `.agents/runs/`), template editor with reset-to-standard, and one-click apply to existing folders.

## 0.8.15

- Human-readable localized errors everywhere in UI: persisted section/project move errors, archive errors, agent-apply errors, and raw `symlink` `ENOENT` failures now pass through `errorText()` instead of showing raw Node.js `ENOENT` strings.
- `linkDirectory()` now wraps `symlink()` failures in localized `file_link_failed` errors matching `moveDirectory()`.

## 0.8.14 — Zero prompt noise, universal rules, collapsed management tree, cleaner export errors and CLI

- **No text injected into thread system prompts.** Removed the `.bb/chats/<id>/{artifacts,notes,tmp}` supporting-files prompt block and session-only custom-rule injection from `bb.agents.configure`. The plugin now attaches only its optional `project-folders` skill (which can also be toggled in Session context). Chat history exports no longer create empty `artifacts/`, `notes/`, and `tmp/` subdirectories.
- **Custom rules always write to `AGENTS.md`.** Removed the “Where it applies / Into BB sessions” channel selector; custom rules are written to `AGENTS.md` (and an existing `CLAUDE.md`) and hidden in Own file mode where the user manages the file directly.
- **Universal default templates, auto-create off by default, and Reset templates.** Replaced the built-in project and section `AGENTS.md` templates with concise, tool-agnostic guidelines free of Git/service assumptions and cross-thread restrictions, turned `AGENTS.md` auto-creation off by default, and added a **Reset templates** button in plugin settings.
- **Projects start collapsed on the management page.** The **Projects** tree on the management page now opens with projects folded by default and automatically expands the project when opened via a section deep link.
- **No more false export errors and raw `pf-error:` markers.** Non-actionable export outcomes (`srv_chat_no_workspace`, `srv_chat_not_in_tree`) are no longer persisted into the `exports` table (stale rows are purged automatically on list), and real export errors are formatted through `errorText()` in the UI language.
- **Fixed Hidden projects & sections layout.** Styled `.pf-hidden-list` and `.pf-hidden-show` so the Eye icon and “Show in the tree” label stay on a single line, and omitted deleted project/section orphans from the list.
- **Expanded CLI and streamlined `project-folders` skill.** Added `list --project <id>`, `rename`, `group-create`, `group-delete`, `reparent`, and `rules apply` to `bb project-folders`, and reorganized `skills/project-folders/` into a compact `SKILL.md` with focused `references/`.

## 0.8.13 — Errors people can read; a new folder is the one you choose

- **Every error now says what happened, where and what to do, in the interface language.** About 190 messages from projects, sections, archives, moves, chat filing, backups and the device's disk were rewritten: they name the project, section, device, chat or folder involved and the next step. They are shown in all 11 UI languages instead of English, without the `experimental_PluginRpcCallError:` prefix. Example: “The folder … is already connected as the project “Мои проекты”. Choose another folder (for example, create a subfolder like “…/My projects/New project”) or open that project.”
- Disk, network and BB failures get plain explanations too: no permission for a folder, folder not found or already there, disk full, BB server unreachable, invalid fields. The CLI and logs keep a readable English first line.
- **Tighter chat branches, especially on phones.** The expand arrow of a chat with subthreads used to sit in a 36 px column on touch screens (24 px with a mouse), so the gap from arrow to chat icon was half again as wide as in folder rows, and every chat in such a list moved right with it. The column is now 20 px everywhere, like the folder arrow and its gap; on touch screens the tap target stays 36 px wide by reaching into the empty guide space on the left instead of pushing the row.
- **A folder created in the folder picker is the one that gets chosen.** Creating a folder now opens it, so **Choose folder** picks the new folder instead of its parent. A folder name typed but not confirmed with ✓ is created (or the existing folder of that name is taken) when you press **Choose folder**. Before, both cases silently chose the parent folder — for a new project that meant “This folder is already connected as a project”.

## 0.8.12 — Subthreads stay under a filed parent; full lists past 200 rows

- **Subthreads of a chat filed by hand stay under it.** A chat dragged or moved into a group or section by hand used to leave its subthreads (AI Factory research and implement workers, `bb thread spawn` children) where their working folder put them — often the project root — so they showed as a separate flat list instead of a branch under the parent. A chat that was not filed by hand now sits where its nearest hand-filed ancestor in the same project sits. Filing a subthread by hand still wins, and **File back where it works** only appears on chats filed by hand.
- **Unfolding a branch no longer pushes other chats out.** The rows of a branch opened by hand used to count toward the list limit, so a parent with many subthreads hid the ordinary chats below it behind **Show all**. They now come on top of the limit.
- **Lists past 200 rows are read in full** ([#9](https://github.com/VKirill/bb-plugin-project-folders/issues/9)). BB will cap an unpaged `threads.list` / `environments.list` at 200 rows. Cache keepalive (pinned chats) and every environment lookup — the tree, archive and restore, project and section moves, section removal, removing a project copy — now page through with `limit`/`offset` (500 per page). Cache keepalive asks only for non-archived chats.

## 0.8.11 — The plugin no longer opens BB's database

- **No direct access to `bb.db`.** The plugin used to write BB's remembered project defaults by opening BB's own database; it now uses the Plugin SDK only. Choosing a project or section in the new-thread composer passes the pinned provider, model, reasoning level, service tier and permission mode to the composer (`experimental_setSelection`), and BB remembers them itself when the chat is created. Only fields that are set are passed.
- Saving a project's execution settings no longer writes anything to BB: the page compares them with BB's remembered defaults (read through the SDK) and says they will apply on the next new chat from the composer. The **Save to BB** button is gone; the `execution_remember` RPC only compares.
- `better-sqlite3` stays a dev-only type dependency for the plugin's own storage handle.

## 0.8.10 — Repointed copies and section paths keep existing section chats

- **Editing a project copy's path (`copy_edit`) or a section's path (`section_path_set`) keeps older chats in their section.** BB environments keep the workspace path they were created with; `copy_edit` now records the root relocation link and rebases completed section moves (and `section_path_set` records the section path link) without forming cycles when paths move again, so existing section chats stay bound to their section and keep exporting instead of falling back to the project root.

## 0.8.9 — Chats in a git worktree stay in their section

- **A chat that moves into a git worktree stays in its section.** AI Factory plans (`/aif-plan --parallel`) and agents that switch a chat to a new checkout create the worktree beside the section's folder (`../bb-plugin-lane-pilot-feature-x`), not inside it, so the chat used to drop to the project root. The plugin now reads on the device which checkout a worktree belongs to and keeps the chat under that checkout's section. A worktree of the project's own folder stays at the project root.
- Only live worktree environments are read, once each; a device on an older build is asked again ten minutes later and the chat stays where it was until then. Chat export (`.bb/chats`) and where a chat runs do not change.

## 0.8.8 — AIF Helper and Lane Pilot are pinned

- **AIF Helper (`aif-chat`) and Lane Pilot are pinned** like Markdown PRO and Env Catalog: no project, section, plugin-wide or subthread rule can leave them out, and every skill they ship stays loaded too. In Session context they are locked with **pinned, always loaded**. Rules that listed them before simply no longer apply to them.

## 0.8.7 — Skills bound to one place, chats inside groups

- **Skills only here.** Session context of a project or section gets a **Skills only here** block: pick a skill and it is bound to that place. It loads in every chat there whatever the skills group says, and in no chat anywhere else — other projects, other sections, chats without a project, subthreads. Elsewhere the skill is locked and labelled **only in: <place>**, so it cannot be ticked back on by mistake.
- A project binds a skill to its own folder and the sections inside it; a section kept in another folder (another game in the same project) does not get it. A section binds it to itself and its subsections. One skill can be bound to several places.
- **Chats inside groups.** A group in the sidebar gets **New chat**, like a section. A group stays a way to sort chats: the chat runs where it would without the group — the nearest section's folder, or the project's main folder, on the machine chosen as usual — and is shown under the group. Dragging a chat onto a group, or moving it there, only files it in the tree; no files move.
- BB's own New thread screen still offers groups as labels only; start a chat in a group from the group's row.

## 0.8.6 — Skill tree and a rule for subthreads

- **Skills grouped by section.** With the Agent tools plugin installed, Session context lists skills under its category tree: section → subsection → skills, the rest under **No section**. A section or subsection has its own box with an on/total count: one click switches all its skills, a partial pick shows as mixed. Sections stay folded until you search. Without Agent tools the list stays flat.
- **A rule for subthreads.** Plugin settings → Session context gets a **Subthreads** group: a rule for chats an agent starts from another chat (`bb thread spawn` with a parent). It is laid over the rules of the project and section the subthread runs in, so subthreads can run with nothing but BB's own plugins and skills and `bb-bridge`. Side chats, forks and plugin helpers (Lane Pilot keeps its role profiles) are not affected.
- The plugin-wide rules now list skills too, so the default list and the subthread rule are edited by ticking, not by typing names.

## 0.8.5 — Change single inherited skills and plugins

- **New mode "As above, with changes"** for every group in Session context of a project or section. The place keeps what it inherits — the plugin-wide default, the project, the section above — and switches single skills, plugins, MCP servers or CLI plugins on or off. The list shows what loads with the inherited rule; a click records only that item, marked **changed here**, and clicking it back removes the change.
- So a default list can grow in the plugin settings ("never load these skills in any project") while one project turns a few of them back on, without copying the whole list. A later change to the default reaches every project that only adjusts it.
- Core still receives a plain allow or deny list; nothing changes for projects that do not use the new mode.

## 0.8.4 — BB's own plugins stay in every session

- **Session context can no longer drop BB's own plugins.** Every built-in BB plugin (BB marks it `builtin`) and every skill it ships stay loaded whatever a project or section rule says: an "only selected" list always includes them, an "all except" list cannot exclude them. The list is read from BB itself, so a built-in plugin a future BB adds is covered too. In the editor they are locked as **required by BB**.
- **Markdown PRO and Env Catalog are pinned.** `md-editor` with its `markdown-pro` skill and `env-catalog` with its skill stay in every session too, locked with the label **pinned, always loaded**: one shapes every .md file an agent writes, the other hands out keys.
- Optional plugins BB installs from its catalog (`browser-automation`, `github`, `memory`, `tasks`, notes) are not built-in and can still be left out.

## 0.8.3 — Make a device copy the section home

- A section's device tab gets **Make home**: the section's home copy moves to that device and the old home stays an ordinary device copy. The repository badge, new nested sections and the card follow the new home. CLI: `bb project-folders home-set <folder-id> <host-id>`. Refused while a section move in the project is unfinished.

## 0.8.2 — Keep touch controls inside chat rows

- Keep branch buttons inside their chat row instead of shifting them across the tree guides. Nested groups reuse their toggle column without a second group indent. Preserve the 36×36 px touch target and show hover backgrounds only on devices that support hover.

## 0.8.1 — Compact chat branch spacing

- Reuse the sidebar’s existing chevron column for chat branch buttons, removing the extra horizontal indent from parents and descendants. Keep normal child guide spacing and the 36 px touch target.

## 0.8.0 — Foldable chat branches

- Forks and child chats appear under their parent inside the same project, section or group. Missing, archived and cross-section parents leave their children reachable as separate rows; cycles never duplicate a chat.
- Fold branches with a separate BB button. Hidden counts and unread, working, waiting or failed indicators describe only the hidden chats. Fold choices stay in this browser; opening another chat reveals its ancestor path once.
- A branch follows its newest activity and any pinned descendant. The short-list limit counts actual rows; pinned, unread, busy and open chats keep their ancestor path. Show all, or explicitly expand a branch, to reveal more. Manual folds still win.
- Tree construction and row rendering are iterative, including very deep chat chains. Menus and drag and drop still target the selected chat and never change its parent.
- Keep the existing SDK pin in production dependencies so Git installs include the backend SDK.
- Updated locked dependencies within existing ranges to resolve the seven reported npm security advisories. No new direct dependencies or higher minimum BB version.

Thank you @a-slvn for PR #8 and its tree implementation, translations and tests!

## 0.7.17 — New folders when changing a section's path

- "Change section path" can now create a new folder on the chosen device: its folder picker has the same "New folder" and "Delete empty folder" buttons as the section and project creation dialogs. Before, adding a path for a section on another machine only let you pick a folder that already existed there.

## 0.7.16 — Drag projects to reorder them

- Dragging a project row in the Projects & Sections panel did nothing when the target or dragged project had copies on several devices; the drop now reorders, and "Move up/down" works on those rows too.

## 0.7.15 — Background helpers of other plugins stay out of chat rules

- Background helpers another plugin spawns under a chat (a Lane Pilot writer, critic or analyst) get no chat-files line, no section session rules and no project-folders skill: their own brief already names their folder and rules. Owner chats, side chats and a plugin's own top-level chats keep everything.

## 0.7.14 — Preserve composer session options

- Keep string and boolean session options selected in BB’s native composer when starting a project or section chat. Previously the plugin’s RPC schema silently removed those selections before spawning the thread.
- Match BB’s non-empty option IDs and cover false values, empty strings, omitted/empty options, invalid values, both environment paths, and service-tier forwarding. No new dependencies or higher minimum BB version.

Thank you @TygerKu for PR #7!

## 0.7.13 — Starts on BB 0.43

- On BB 0.43 the plugin installed but every start failed with "ENOENT … dist/package.json". The server read its version from a file that only newer BB places next to the built bundle. It now also reads the plugin's own package.json and never fails the start over it.

## 0.7.12 — Installs on every BB from 0.43.0

- The plugin installs again on BB 0.43.0–0.43.2. Until now it asked for BB 0.43.3 or later, and an older BB refused the install with "no release … runs on this bb within the newest 10 releases".
- On BB before 0.43.3 the Section control in BB's New thread screen is not shown, because that BB cannot let a plugin set the composer's pickers. A section is still picked from the tree in the environment picker; everything else works the same.
- BB older than 0.43.0 lacks the environment API the plugin is built on, so it still cannot install there: update BB.

## 0.7.11 — Compact chat tree on phones

- The «Inactive» status pill is gone at every width: an idle chat needs no label.
- On phones (narrower than 768px) a chat's status is an 8px dot on its provider icon instead of a text pill, so titles get most of the row.
- On phones the ⋯ button shows only on the open chat; hold any other row for half a second to open its menu.
- On phones each nesting level takes 8px, chat rows start at their section's edge, and the whole row height is tappable.
- On phones «New project» is an icon button.
- With no saved language and no Russian page language, the phone's own language decides, so a Russian phone shows Russian labels.

## 0.7.10 — Reset every project to the shared model and agent at once

- The plugin settings page («Provider, model and agent») now lists the projects and sections that pin their own model or agent, with a «Reset everywhere» button. After a confirmation every one of them takes the plugin-wide model and agent again; machine, environment and access pins stay. Projects that pinned a model also get the shared choice written into BB's remembered defaults, as a project save does.

## 0.7.9 — Other plugins see a section's folder on every device

- `sections_list` now also returns `paths`: the section's folder on each device set with `path-set`. A section whose home copy is on one machine and a second copy on another is no longer seen by other plugins as living on the first machine only; Lane Pilot uses it for nightly docs and section settings in every copy.

## 0.7.8 — The project's provider becomes BB's remembered choice

- Saving «Provider, model and agent» on a project now also writes it into BB's remembered project defaults. A chat created without a provider (`bb thread spawn` without `--provider`, a new chat outside a section) starts on the same provider, model, reasoning and access mode instead of whatever BB remembered last.
- Only the project level writes: a section pin keeps applying to that section's chats alone, and the plugin-wide default never overwrites every project. A project that inherits the plugin-wide default gets a «Save to BB» button.
- A provider with no live bridge on the project's machine is never written. The project page warns when BB remembers such a provider (chats without a flag would fail) or something other than the plugin's setting.
## 0.7.7 — A failed section move no longer locks the project

- If a section move failed but the section already points at its new folder, repeating the move now closes it. Before, the leftover record kept blocking messages in every chat of the project with «The chat section is archived or moving».

## 0.7.6 — Roomier section rows on phones

- On a phone, section rows no longer show the GitHub link and the «New chat» button, so section names stay readable; «New chat» is now the first item of the row's «…» menu.

## 0.7.5 — Auto-archive failed chats too

- Auto-archive now also moves old chats whose last run ended in an error. Running, starting, waiting and pinned chats are still left alone.

## 0.7.4 — Auto-archive old chats

- New settings section "Chat auto-archive": when enabled, chats with no activity for N days (7 by default, 1–365) move to the BB archive. Checked hourly, with an "Archive" button to run it at once.
- Pinned, running, waiting-for-reply, queued and nested chats are never archived. Archived chats can be restored from the BB archive.
- Off by default.

## 0.7.3 — Correct chat nesting at every tree depth

- Place project, section and nested-section chats one full level below their parent. Guides align with parent chevrons, and Show all shares the chat marker/text column.
- Use shared tree geometry so Classic and Provider and status keep the same indentation in Pokecut and Default, including narrow sidebars and zero-indent settings.
- Add regression coverage for tree geometry, root/section/nested chat containers and preserving an enabled provider/status preference across plugin reloads. Existing saved preferences remain authoritative; Classic is still the default for users who have not enabled the option.

Thank you @TygerKu, @MoYiha, @rigerc and @victorlitvinenko for your contributions to Projects & Sections!

## 0.7.2 — Responsive settings with readable explanations

- Wrap settings controls below their labels when the available pane is narrow, keeping long explanations and Russian labels readable. Verified in the live BB interface at 900px and 390px viewport widths, with Pokecut and Default fallback colors.
- Includes the 0.7.0 community features and the 0.7.1 status-pill sizing fix. Provider/status display and repository visibility checks remain off by default.

Thank you @TygerKu, @MoYiha, @rigerc and @victorlitvinenko for helping improve Projects & Sections!

## 0.7.1 — Readable status pills in narrow sidebars

- Keep optional chat status pills readable beside long chat titles; only the title shrinks. Found and checked in the live BB sidebar after 0.7.0.
- Includes the community features from 0.7.0: manual project order, optional native provider icons, new-project starting folder and safer GitLab/Bitbucket links.

Thank you @TygerKu, @MoYiha, @rigerc and @victorlitvinenko for your contributions to Projects & Sections!

## 0.7.0 — Community contributions and safer repository links

- Preserve manually configured project order while activity sorting reorders sections (#3, @TygerKu).
- Add opt-in provider icons through BB’s native renderer and theme-aware chat status pills; Classic remains the default (#2, @TygerKu; closes #1, @MoYiha). Follow the BB interface language when no plugin language override is saved.
- Add a starting folder setting for new projects, with same-device home fallback, explicit warnings and protection against stale device responses (#5, @rigerc).
- Add GitLab.com subgroup and Bitbucket.org repository links and a visible lock badge (#4, @victorlitvinenko). Visibility checks are now off by default, including on existing installations. Anonymous checks send only the canonical repository identity; credentials and local paths are excluded. Redirects are rejected, requests time out after four seconds, and results are cached across devices for 30 minutes with a bounded cache and four concurrent requests. A 404 is labelled “Private or unavailable”.
- Retain the legacy GitHub host method and folder fields for compatibility. Section removal, move semantics and dependencies are unchanged.

Thank you @TygerKu, @MoYiha, @rigerc and @victorlitvinenko for contributing fixes, ideas and features to Projects & Sections!

## 0.6.37 — Mark all as read and a shorter section menu

- Section, group and project-root menus gain «Прочитать всё»: it marks every unread chat in the subtree (the whole project from the root), skips archived chats and chats waiting for a question or approval, and is hidden when nothing in the subtree is unread.
- The row context menu keeps essentials and one «Сортировка ›» submenu; appearance, working rules, change path and move to group stay in the Panel «Действия» menu.

## 0.6.36 — No CLAUDE.md bridge: sections get the project's rules again

- The plugin no longer creates a one-line `CLAUDE.md` (`@AGENTS.md`) next to AGENTS.md, does not rewrite the project root's CLAUDE.md when project rules are saved, and adds the custom block only to a CLAUDE.md that already exists.
- Why: Claude Code 2.1.277+ reads AGENTS.md itself when there is no CLAUDE.md, but it does not expand an `@AGENTS.md` import above the session's folder without an approval a BB session never gets. So the root bridge hid the project's rules from every section chat (seen live in «Клиенты»: a chat in a client folder answered «AGENTS.md is not in my context»; without the root CLAUDE.md it answered from the rules). Existing CLAUDE.md files are left as they are; remove a pure `@AGENTS.md` stub at a project root to let sections see the root rules.

## 0.6.35 — Keepalive ignores far-future queued messages

- Pinned Claude thread prompt cache keepalive no longer gets blocked by queued messages scheduled for after cache expiry (`sendAt >= idleAt + 60 min`).
- Queued messages due earlier than `idleAt + 60 min` or due immediately continue to block keepalive pings.
- Skips of pinned Claude threads are logged at debug level with the reason.
- Implemented `recordPingSent` to record `lastPingAt` in the SQLite-backed store after dispatching keepalive pings.

## 0.6.34 — Lean default AGENTS.md templates

- Shipped lean default `AGENTS.md` templates for projects and sections: trimmed owner-specific workflows (solo development, commit straight to main, unconditional service restart) and generic coding rules, keeping only non-inferable essentials.
- Removed duplicated `.bb/chats` layout instructions from the default templates in favor of the plugin's session instruction hook.

## 0.6.33 — Stock BB compatibility

- Set `engines.bbPluginSdk` to `>=0.4.104` to reflect experimental SDK features used by composer and server integrations.
- Prompt cache keepalive is now opt-in (`enabled: false` by default) and uses a language-neutral keepalive ping prompt.
- Hardened `message.dispatch` hook: evaluates thread relocation barrier efficiently without serializing full blocks unless blocked, and safely falls back to proceed on internal bookkeeping errors.

## 0.6.32 — Project and section card redesign

- Clear card header with primary actions («Новый чат», «Новый раздел») and a ⋯ menu holding secondary actions, with «Удалить» placed last in destructive style after a separator.
- Underline navigation tabs for «Правила / Провайдер / Контекст сессии».
- Sticky dirty-driven save bar for the rules tab in all modes, fixing custom rules and startup instruction saving in «Свой файл» mode.
- Collapsible AGENTS.md / CLAUDE.md file editors with ~11-line collapsed preview, fade, auto-expansion on edit, and collapse on host switch.
- Auto-growing textareas for «Свой шаблон», «Свои правила» and «Стартовое поручение».
- «Куда применять» moved to the «Свои правила» label row, showing static text with help in «Свой файл» mode.

## 0.6.31 — Keep prompt cache warm for pinned threads

- Pinned idle Claude threads get a short keepalive turn before their prompt cache expires (configurable in plugin settings: enabled, period 3–59 min, max wakes).
- The wake counter resets after a real idle and counts keepalive turns.
- Pings never override the thread's model, permission mode or reasoning level, and do not trigger on unpinned, archived, active or non-Claude threads.


## 0.6.30 — Machine names in Own machine

- The **Own machine** list is the place's machines (home host first, then folder paths), shown by their BB names. A host BB knows never appears as a raw id; an unknown pin shows as an unknown machine.

## 0.6.29 — Machine per project and section

- New **Own machine** switch in the Provider tab of project and section settings: pick a device that already has a folder for that place. Inherited section → parent → project → global, like the environment pin.
- The plugin's New chat screen and the project chip in BB's composer preselect that machine for a new session. Places without the pin keep the previous host choice.
- Environment and machine rows no longer show the extra **as in BB** caption when nothing above them is pinned.

## 0.6.28 — Environment per project and section

- New **Own environment** switch in the Provider tab of project and section settings: **In folder** or **Separate worktree**. Inherited section → parent → project → global, like the model and permission mode.
- The plugin's New chat screen and the project chip in BB's composer preselect that environment for a new session. Places without the pin work as before.

## 0.6.27 — Full backup of plugin data

- Export and import every durable table plus plugin settings as one JSON file: RPC `backup_export` / `backup_import`, CLI `bb project-folders backup` and `restore <file> [--merge]`, and **Export everything** / **Import everything** in plugin settings.
- Row ids are kept. Import runs in one transaction and is refused while a move or archive is in progress. Appearance-only export and import are unchanged.

## 0.6.26 — Parent keeps chats when a child shares the folder

- If a section and a child (or deeper descendant) point at the same folder, chats there belong to the parent. A chat filed into the child stays there. Sibling sections that share a folder still stay unbound.

## 0.6.25 — Sort headers on phones

- In the ⋯ menu on a phone, **Chat sorting** and **Section sorting** headers keep the icon on the same line as the text, at the size of other items.

## 0.6.24 — Delete-section dialog spacing

- Choice cards in **Delete section** have more padding, a title row for the radio, and an indented hint.

## 0.6.23 — Delete a section without always archiving

- **Delete** in the section menu opens a choice: remove from the tree (files stay, chats go to BB’s chat archive), archive into the project, or delete files and chats.

## 0.6.22 — Hide from the management page too

- **Hide from the tree / Show in the tree** is also a button on the project and section page, next to Rename and Appearance, and an item of the page's tree menu; 0.6.21 had it only in the sidebar menu.

## 0.6.21 — Hide projects and sections from the tree

- **Hide from the tree** in the menu of any project or section takes it out of the sidebar on every device; its chats and the work in it go on as before.
- **Show hidden projects and sections** in Chat list settings brings them back, dimmed, with **Show in the tree** in their menu; the same settings list everything hidden by name, each with a way back.

## 0.6.20 — Archive every device copy on project delete

- **Move files to the archive** now archives each local working copy, not only a single-folder project.

## 0.6.19 — Project-root chats stay at the project

- A section that points at the project folder no longer steals chats started at the project. Those chats stay at the root unless you file them into the section.

## 0.6.18 — Shared section folders and per-device paths

- Several sections (SEO, Ads, SMM) may point at the same folder.
- A section can have its own path on each device, like a project copy: card device tabs, `section_path_set` / `path-set`.

## 0.6.17 — Sections for other plugins

- A read-only, discoverable `sections_list` RPC gives other plugins a project's sections with their folders, so Lane Pilot can keep settings per section.

## 0.6.16 — Lane Pilot from a section chat

- A section's new chat forwards the composer's hidden plugin data (`pluginSubmission`) to the thread; the request schema dropped it, so a Lane Pilot profile never reached its dispatch hook.
- A Lane Pilot profile enabled in the composer wins over the section's pinned agent, as a hand-picked agent already does.

## 0.6.15 — Background history export

- Coalesce automatic export events in a persistent, serial queue; retry failures without holding lifecycle handlers open.
- Skip unchanged snapshots, use 20-segment pages and yield between requests. Changed history still traverses the full timeline.
- Keep manual sync, move and archive exports complete; preserve the previous snapshot on a failed page write.


## 0.6.14

- The required flag from BB now reaches the Session context editor; the RPC schema dropped it in 0.6.13.

## 0.6.13

- **The lock follows BB.** A plugin BB itself marks as required (`required` in the experimental context contributions) is shown locked in Session context too, not only the ones this plugin knows about.

## 0.6.12

- **What BB needs stays in every session.** In Session context, Project checkout (`environment-project-checkout`), Project folders and the `bb-bridge` MCP server are listed first, marked as required by BB, and locked: ticked in an "only selected" list, unticked in an "all except" list. Saved rules never send them to core as excluded, and an allow list always includes them, so threads keep loading.

## 0.6.11

- **Opening a chat does not move its project or section.** Sort still uses unread replies, a busy agent, and real conversation activity. A visit or read without a message is ignored.

## 0.6.10

- **No empty ⋯ menu in the section composer.** The one-click Section control is a fallback for when BB's project chip is missing and renders nothing otherwise; as a composer action it still took a plugin slot, and where it was the only overflow item BB showed ⋯ opening on nothing. It is a banner now, so it takes no slot.

## 0.6.9

- **An excluded BB plugin is gone from the place, not just from the session.** With BB core `vk.8` a plugin the section's rules leave out shows no controls in that place's composer (new thread and follow-up) and its `message.dispatch` hooks are skipped there. The hint under BB plugins says so.

## 0.6.8

- **Session context shows what each BB plugin adds to a session.** Under every plugin in the BB plugins group: instructions, how many tools and skills, whether it picks them per thread, or that it adds nothing to sessions. Plugins that shape the session are listed first. Needs BB core `vk.7`.

## 0.6.7

- **The project and section card switches between Rules, Provider and Session context.** Session context stays hidden when BB has no experimental session API, so stock BB is unchanged.

## 0.6.6

- **Two more switches in Session context.** **Project instructions** leaves out `AGENTS.md` / `CLAUDE.md` of the section folder and its parents and the workspace `.bb/AGENTS.md` (Claude Code and Codex fully, OpenCode together with its project config, not Cursor). **Skills and plugins from claude.ai** stops Claude Code syncing them from the account. Both inherit like the other groups; they need BB core `vk.6`.
- **Opening an unread chat no longer drops its section.** The open chat keeps that section at the top; unread still ranks above idle ones.

## 0.6.5

- **Chat sort and section sort are separate items in ⋯ and right-click.** Chats: activity, title, newest. Sections: active first or manual order.

## 0.6.4

- **Sections with live chats float to the top.** An unread reply goes first, then a busy agent, then recent activity. Manual order stays on the management page and when the chat-list switch is off.
- **Idle sections collapse after a set time, including empty ones.** The threshold is hours or days (default 2 hours).

## 0.6.3

- **MCP servers of Claude plugins are offered in the editor.** The machine inventory reads the `.mcp.json` of every enabled Claude plugin (agentmemory, winnow…). With BB core `vk.5` an allow list can keep such a server on its own.

## 0.6.2

- **Cursor honors the MCP group too.** With the matching BB core (`vk.4`) a Cursor (and Grok) session drops MCP servers the rules exclude; the hint next to the editor says so.

## 0.6.1

- **The session switch for `<dataDir>/AGENTS.md` says what it is.** “Personal BB rules” is now **BB-wide instructions**, with the file's path on the BB server and a note when the file does not exist. Groups with no rule anywhere read **BB default** instead of “as in BB”.

## 0.6.0

- **Session context, on BB builds that support it.** A new settings section and a block on every project and section card choose which BB plugins, skills, MCP servers and CLI plugins an agent session loads, and whether personal `<dataDir>/AGENTS.md` rules apply. Groups inherit one at a time from the section above, the project and the plugin. The rules reach core through the experimental `bb.agents.experimental_vkSessionPolicy`; the editor lists names found on the section's machine. On stock BB the API is absent, the UI stays hidden and nothing is sent.

## 0.5.6

- **Working rules no longer dump the file over the chat.** Right-click → Working rules put `CLAUDE.md` in an unbounded preview. The Own file tab now edits `AGENTS.md` and `CLAUDE.md` in capped fields, and `rules_read` accepts either a string or `{ content }` from `files.read`.

## 0.5.5

- **Chats nobody opened for 48 hours hide under Show all.** Each section still respects the count limit; pinned, unread, busy and the open chat stay in the short list. The hours are a chat-list setting (0 turns the age rule off).
- **The GitHub mark follows a nested folder and refreshes after the host lookup.** Walking up finds `.git` under a section that is not the repo root. After the host batch fills the cache the tree republishes, so a newly pointed section does not stay unmarked. An anonymous GitHub lookup paints a private (or missing) repo as a black cat.

## 0.5.4

- **A section with a GitHub remote shows a small GitHub mark left of +.** The plugin reads `.git` and `origin` on the section's machine (HTTPS or `git@github.com:`), then lists `githubUrl` on folders and roots. Groups stay unmarked. The first list may omit the mark until the host batch returns; a click opens the repo and does not expand the row.
- **Section rules are no longer capped at two levels.** Creating a section or applying the template writes `AGENTS.md` at any depth (groups still skip). The Rules card and apply list follow the same rule: nearest ancestor, then the project, then the shared template.

## 0.5.3

- **The chip keeps naming the section it applied.** Choosing a section sets its project, which remounts every plugin surface in the composer — so the chip fell back to the project name a moment after choosing, as the live check on the hub showed. The chosen place now lives in a store the surfaces share, kept in the tab and published to all of them, and a pick that belongs to the project being switched to survives the switch.
- **Every project BB offers is in the chip, in BB's order** — including **No project** and a project the plugin has no folder for. Replacing BB's chip must not take a place to work away; the plugin's tree only adds the sections underneath.

## 0.5.2

- **The section tree is in BB's project chip now.** Pressing **New thread** in the sidebar opened a chip with a flat list of projects: the sections were only in the plugin's own screen or behind the composer's **Section** control, which BB folds into the `⋯` overflow when the action row is full. The chip now opens the whole tree — projects with their sections under them, every device — and picking a place sets both the project and the environment. The separate **Section** control stands down while the chip is in charge, so the row is not asked for the same choice twice; if BB's chip cannot be found, the control is still there.

## 0.5.1

- **The Section control no longer disappears.** It rendered nothing while the composer had no project yet, no sections on the chosen device, or the tree still loading — which read as a missing feature. It now always sits in the action row and says what it is waiting for.

## 0.5.0

- **Pick the section right in BB's New thread screen.** A **Section** control now sits in the composer's action row, next to the model and the machine: choose a section and the composer's environment switches to that section's folder on its machine. Until now the tree was two clicks deep, inside the environment picker. Needs BB 0.43.3, whose composer lets a plugin set the pickers.
- **The folder menu under the composer no longer opens off-screen.** It was centred on a chip that sits at the composer's left edge, so a wide tree hung past it.
- Rebuilt against the plugin SDK of BB 0.43.3.

## 0.4.24

- **A refused folder says who already holds it.** "This path is already in the tree" left you hunting: the folder is one section, and the section that has it is often in another project. The refusal now names it — "This folder is already the section “Parser” of “Clients”" — and an overlap says which way it goes, inside or containing. A folder taken by another project's own root names that project too.

## 0.4.23

- **The machine badge appears only when the machines really differ.** Filing a chat into a section of its own device is an arrangement of the tree, not a mismatch, so those rows stay clean. A chat sitting in a section bound to another machine — the folder on the server, the chat on the laptop — still says which machine it runs on, with the folder in the tooltip.

## 0.4.22

- **An agent can set the rules of a project or a section, not just type into the file.** `bb project-folders rules show|set` writes the same record the card writes, so asking a chat for "rules for this section" now leaves the card on **Custom template** with the text in it, instead of on Default with an edit the next apply would overwrite. The plugin skill explains the modes, the inheritance and what section rules should contain.
- **Saving a custom template writes it to that place's AGENTS.md at once.** Until now only a project did that, and a section's own template waited for the next **Apply to existing sections**.

## 0.4.21

- **A moved chat is listed where you dropped it, whatever its agent can do.** The chat is filed into the destination the moment you move it, so the tree follows immediately; when its own agent then switches the working directory, the filing is dropped and the chat belongs to that section outright.
- **A provider without the directory tool no longer leaves the move hanging.** Cursor Grok, for one, has no `update_environment_directory`: it failed the call and answered as if it had moved. The plugin now settles the move at the end of that turn — the folder stays, the chat keeps the badge naming the machine it runs on, and nothing is left pending. The request also tells the agent to say plainly that it has no such tool instead of confirming a move that did not happen.

## 0.4.20

- **BB's own New thread screen can start a chat in a section.** The environment picker gains **Project section**, and the plugin draws the section tree of the chosen project and device beside it. Until now that screen knew projects only, so a chat started there — including one handed off to a new thread — landed in the project root.
- **It also says where the chat will start.** A line under the composer names the section of the environment being reused, because BB's project chip names the project and stops there.
- The section folder belongs to the project, never to the environment: retiring a chat never touches it.

## 0.4.19

- **A chat handed off to a new thread shows its section again.** The new chat exists before its workspace does, so the very first lookup answered "no workspace yet" and the project chip stayed on the bare project name. The lookup now says it is not ready instead of failing, and the label asks again until the workspace arrives.
- **The badge on a chat filed elsewhere names its machine**, not its folder: what matters about a chat sitting in another device's section is where it actually runs. The full path stays in the badge's tooltip.

## 0.4.18

- **Moving a chat into a section on its own device now takes its working folder along.** Until BB exposes the directory switch to plugins ([get-bb/bb#3904](https://github.com/get-bb/bb/issues/3904)), the chat performs it: it receives one agent-only request and calls its own `update_environment_directory`. That spends one turn of the chat's model and needs a provider that has the tool.
- Nothing moves until the chat answers: while the request is pending the chat keeps working in its old folder, and its own messages are not blocked. Once it reports the new directory, `.bb/chats/<id>` follows and the chat is listed by that folder — no "works in" badge left over.
- A section on another device still takes only the place in the tree, because a chat cannot change machine.

## 0.4.17

- **A chat that shows the folder it works in keeps one line.** The badge after the title took the truncation rules meant for the title, so such a chat grew into a three-line block in the tree instead of ending in an ellipsis.

## 0.4.16

- **The panel no longer crashes while pinning a provider.** BB's picker resolves its own catalog and reports the result back; this plugin answered with the inherited service tier again, the two never agreed, and React stopped the whole panel with "Maximum update depth exceeded" — after which the section tree stayed dead until the page was reloaded. A group that is switched on now reads only what it pins itself, and a group that is off ignores what the picker says.
- The new-chat composer keeps its place while the pinned values load, instead of remounting around BB's own composer.

## 0.4.15

- **Saving provider and model no longer fails.** A group switched off left an `undefined` behind in the request, and the server refused the whole save with `rpc input at $input.value.serviceTier is not a JSON value`.
- **A card opened from the ⋯ menu or a link loads its rules.** The key arrived before the tree, the first read had no row to ask about and nothing asked again, so **AGENTS.md rules** stayed on "Loading…" until you switched settings sections and came back.

## 0.4.14

- **A new chat can start with the right provider, model and agent.** The plugin as a whole (**Settings → Provider and agent**), a project, and every section — at any depth — can pin the provider and model with their reasoning level and service tier, the permission mode, and the native session agent. A chat created there opens with them.
- **Inherited group by group, nearest place wins.** A section can take its project's model and still pin its own agent, or set **No agent** to refuse the one its project pinned. A group left off falls through to the section above, then the project, then the plugin, then BB's own remembered choice — nothing changes BB's defaults, and nothing is written to disk.
- **Seeds, not locks.** The composer opens with the values filled in and its own pickers still win for that chat.
- **Agents come from the CLI Agents plugin.** Claude Code, Codex and OpenCode agents are listed from the section's own machine, and the choice is bound to the chat it was created for, so two chats started at the same moment never take each other's agent. An agent picked by hand in the composer wins. If a pinned agent cannot be applied — machine offline, agent renamed, plugin off — the chat is not created and the error names the place and the reason. Without that plugin, provider and model still work.

## 0.4.13

- **One project in the new-chat folder picker.** A project with copies on several machines no longer appears once per device. Pick the folder once; the composer's machine control chooses which copy the chat opens in. Sections of every device stay in that same tree; a section still lives on its own device.

## 0.4.12

- **Phone: the folder ⋯ menu no longer crashes the sidebar.** On a narrow screen the menu is a sheet, but the “Chat sorting” submenu still used desktop Radix parts. Opening ⋯ threw, and BB fell back to its own chat list.
- Nested sections stay indented in that same sheet, instead of lining up as a flat list.
- A long section path under the composer is truncated so it no longer runs over the next chip.

## 0.4.11

- **Move a chat to any section of its project.** Moving a chat now files it into the section you pick — only its place in the tree changes, and it works everywhere: a chat that runs on a server can sit in a section of a Mac, because nothing about the chat's own folder is touched. Drag and drop and **Move to section…** both do this.
- Why the old behaviour could not work: moving a chat's working folder needs BB's directory-update API (`threads.update({ experimental_directory })`) from `docs/bb-native-thread-relocation.patch`. Without that patch the server rejects the field, so every real move failed; with it, a move still cannot leave its machine.
- A chat filed away from the folder it works in shows that folder next to its name, and its menu offers **File back where it works**.
- Only a group refuses a chat — it holds sections, not chats — and a chat stays in its own project.

## 0.4.10

- **A refused destination says why.** Dragging a chat onto a section of another device did nothing at all — no highlight, no message. The row now marks itself as refusing (dashed outline) and the drop answers: the chat's device against the section's device, plus the way around it — move the whole section in the tree with **Move to group…**. Groups, foreign projects and a project without a folder on the chat's device explain themselves the same way.
- In **Move to section…** the reason sits on the row of every destination that cannot take the chat, so a greyed-out row is no longer a dead end.

## 0.4.9

- **Move a chat out of a section to the project level**: the destination tree now draws the project once and the project row means the project folder on the chat's own device, so a chat that lives in a section on another device is no longer stuck. Before, the project appeared once per device copy and the row of the other copy was greyed out.
- The destination tree lists sections on other devices under their tree parent, the same as the chat list: a chat's own section is no longer missing from the list. Such sections are disabled while the chat stays on its device, and the chat's current place is marked.
- Dropping a chat onto the project heading works the same way for a chat running on another device copy of the project.

## 0.4.8

- A section can now hold a section on another device directly, without a group in between: New section offers every device where the project has a folder.

## 0.4.7

- **Sections on another device inside any group**: a group inside a section now offers every device where the project has a folder, so a Mac section can hold a group with a section on a server. The tree marks such a section with its device name.
- **A section in any folder of its device**: the folder button in New section can go above the parent and pick any folder, for example a website folder on a server. Folders inside the parent stay ordinary subfolders; the disk root, other sections, other BB projects and folders containing the project are refused.
- Archiving a section whose folder is outside the project keeps the files in place and archives only its chats and tree record; restore brings them back. A section holding sections on other devices or outside its folder asks to move or archive them first.
- Such sections can move to any group or section of their project and change path anywhere on their device except another project.
- The folder picker can always go up a level, even when the current folder is missing on the device.

## 0.4.6

- **Groups**: a section without a folder that only arranges the tree. Create one with **New group** in any project, section or group menu or card. Sections created inside a group get their folder in the nearest real folder above; a project-level group can hold sections from every device copy of the project.
- **Move to group…** in the section menu and card, or drag a row onto a group on the management page: only the place in the tree changes, the folder, files and chats stay put.
- Groups have no chats or rules and do not count as a level, so grouped sections keep their rules. They get their own default icon, can be renamed and styled, deleted when empty, and are archived and restored together with a section that contains them.

## 0.4.5

- Rewritten README in English and Russian: why the plugin exists, every feature in detail, and screenshots of the chat list, appearance, AGENTS.md rules, section archive, import & export and language settings.
- Updated marketplace overview.
- Remove a stray divider above the only row of the Language settings.

## 0.4.4

- The plugin interface keeps the language chosen in the plugin: its pages, tree, dialogs and menus carry `data-bb-ru-skip`, so BB-wide DOM translators such as the Russifier plugin no longer turn part of an English interface into Russian.

## 0.4.3

- Fix appearance choices snapping back right after a click: loading saved preferences dropped optional level fields such as the color, so every preset or color change was saved but then replaced by a colorless copy. Colors now survive the save and reload round trip.

## 0.4.2

- **Language section** in the settings menu, on both the management page and the BB settings page. The interface is English by default; the choice is stored per browser.
- No more wrapped labels in Appearance: the active preset is marked with a corner badge, level tabs share the width evenly (**Level 3+**), and the color mode cards show a short title with a secondary explanation.

## 0.4.1

- **Settings navigation instead of tabs**: on the management page the tree sidebar gains a **Settings** list above the projects — Chat list, Appearance, AGENTS.md rules, Section archive, Import & export; picking one opens it in the main pane, picking a project opens its card. The plugin page in BB settings shows the same sections with its own side rail. `settings/<section>` deep-links to a section.
- **No more raw configuration block**: the AGENTS.md rules moved from declarative plugin settings into the plugin database, so BB no longer renders the long template fields above the plugin's settings. Existing values are migrated once on load. `bb plugin config project-folders` no longer lists these fields; use the settings screen.
- Every section is split into titled groups with explanations: chat order, section collapsing and tree view; ready-made styles as visual cards, color mode as radio cards, one level at a time with a live preview highlighting it; export and import as separate blocks. On/off options are switches.

## 0.4.0

- **One settings screen**: the management page and the plugin page in BB settings now render the same settings in four tabs — Chat list, Appearance, AGENTS.md rules, Import & export. Chat list settings moved from the browser to the BB server, so every device shows the same values; the old browser values are migrated on first load.
- **Appearance**: icon, color and fill per level (projects, sections of levels 1, 2 and 3+). A curated Hugeicons set with search or any emoji; twelve theme-friendly colors or a custom one; no fill, icon badge, left stripe or row background. Presets: Standard, Monochrome, By level, By project (sections take their project's color). Live preview.
- **Per project and section look**: ⋯ → Appearance sets its own icon, color and fill, optionally cascading to nested sections, plus its own chat sort order and limit.
- **More list settings**: adjustable auto-collapse threshold in hours, bold unread sections on/off, compact density and nested indent.
- **Import & export** of all preferences and looks as JSON.

## 0.3.12

- **Manual folder collapse**: manual collapse now takes immediate precedence even if a chat inside is active or an agent is working in the background. You can start a task in a chat and collapse the section while the agent runs.
- **Unread hierarchy indicator**: section and project names now render in regular weight (same as the "New project" button) by default, and become **bold** only when an unread chat exists anywhere in their hierarchy.

## 0.3.11

- Fix inactivity detection: reading or clicking an old chat no longer resets the inactivity timer. Inactivity now tracks real conversation activity (`latestAttentionAt`, active agents, creation), so sections whose chats haven't had messages for > 2 hours collapse properly even if their threads were viewed.

## 0.3.10

- **Change section path**: sections finally get the move action projects always had. The ⋯ / right-click menu of a section and its card offer **Change path** (the project root keeps **Move**): pick a new, nonexistent folder on the same device and the whole section folder relocates with hidden files and chat history — or pick an existing folder and the section re-links to it, for the "I renamed the directory outside BB" case. Either way the old path stays as a compatibility symlink so existing chats keep working, and nested sections, chat exports and archive manifests are remapped. Workspace paths recorded before a finished move now resolve through completed section moves too, so chat labels, bindings and exports keep pointing at the right section. Running chats and queued work block the move; interrupted moves persist a barrier and can be retried from the new **Unfinished section moves** card. CLI: `bb project-folders move-section <folder-id> <absolute-path>`.
- **Auto-collapse inactive sections**: sections with no chat activity for more than 2 hours automatically collapse so old chats don't clutter the project tree. Actively running agents, open chats, and manual toggles keep sections expanded, and the feature can be toggled in plugin settings or the section menu.

## 0.3.9

- The plugin settings gained the same two controls as a project or section: **Where it applies** for the shared custom rules, and a shared **Startup instruction**. A plugin-wide rule addressed to BB sessions now reaches every chat started from BB without touching a single AGENTS.md.
- Every heading of the default-rules block carries a **?** with an explanation on hover or keyboard focus.

## 0.3.8

- Custom rules choose where they apply: **Into the file** appends them to AGENTS.md and CLAUDE.md as before, **Into BB sessions** writes nothing to disk and hands the text to the agent as session instructions, and **Both** does the two. A terminal session on the machine keeps seeing only what is in the files; a chat started from BB also gets the session rules of the nearest project or section.
- New **Startup instruction** per project or section: a one-shot text appended to the first message of a new chat there — "run the skill and send the current tasks", say. It is never written to the files, never repeated on later turns and never sits in the session instructions.
- Both fields moved out of the mode tabs, since they apply whichever way the folder's AGENTS.md is kept, and every heading in the rules block now carries a **?** with an explanation on hover or keyboard focus.

## 0.3.7

- A new chat or section started from a project card follows the device tab that is open, instead of always using the project's first copy.
- A root chat no longer fails when the composer points at another device: the plugin now uses that device's copy of the project. A section chat still refuses — a section exists on its own device only.

## 0.3.6

- **Per-device working copies**: a project can hold its own working folder on every connected device — one path on the Mac mini, another on a server, a third on the MacBook. The sidebar keeps one entry per project, while the project card gains **device tabs for every machine BB knows**, each with a solid bolt while that machine is connected. A tab with a copy shows its folder as a path field with a folder button; a machine without a copy says so and offers **Add copy**, which opens the Working copies dialog with that device preselected — the folder is created when missing and seeded with AGENTS.md. The folder button opens that device's folder browser, where folders can be created, and the action follows what you pick: a place that does not hold the project folder yet means **Move** — the folder relocates with everything inside, the old path stays as a link for open chats, and sections, chat exports and archives are remapped — while a place that already holds it means **Use this folder**, which only re-registers the path. Every copy keeps its own AGENTS.md and CLAUDE.md; project-level rules are written to all of them. New chats pick the device in the composer's project dropdown (each copy is listed with its device name), and a **Configure** item in the ⋯ / right-click menu jumps to the project's settings. The last copy is protected; copies with sections or chats must be cleared first. CLI: `bb project-folders copy-add` / `copy-remove`.

- Default `AGENTS.md` rules: new plugin settings add separate **project** and **sections** templates with an auto-create toggle. Creating a project, section or subsection seeds `AGENTS.md` with the matching template wrapped in `<!-- bb-project-folders:agents:start -->` / `:end` markers at the end of the file. Existing content above the markers is never modified; existing files receive the block appended at the bottom, and later template edits rewrite the same block in place.
- Shipped English rule presets: the project template distills working-project practice (verify the host, read component docs before editing, file placement, result artifacts, records, secrets, evidence discipline), and the sections template merges Karpathy's coding guidelines — think before coding, simplicity first, surgical changes, verification criteria.
- Rules are hierarchical: plugin settings hold the shared defaults — including shared **Custom rules**; a project can set its own project and sections templates plus its own custom rules (applied to its root and new sections inside it); first and second level sections can set their own template and custom rules; third-level sections get no rules at all. The nearest value wins down the tree. The details pane and the Rules dialog show the mode as three tabs — **Default**, **Custom template** and **Own file** — and the open tab is what the folder uses once saved. The custom tab holds the templates, prefilled from the existing managed block; the **Own file** tab edits the AGENTS.md and CLAUDE.md of the selected device directly and tells the plugin to write nothing there. Custom rules land at the bottom of AGENTS.md and CLAUDE.md (when it exists) on save or apply; clearing the field removes the block.
- Adopted folders: when a project or section is created on a directory that already has AGENTS.md, the plugin leaves AGENTS.md and CLAUDE.md untouched and does not inject anything automatically. A file without the plugin's markers opens on the **Own file** tab and is skipped by **Apply to existing sections**; switch the folder to one of the template tabs to let the plugin manage it. When AGENTS.md is missing but CLAUDE.md exists, a one-line `@AGENTS.md` CLAUDE.md bridge is only created for new files.
- **Apply to existing sections** writes the effective template into every project and allowed section at once — skipping folders kept on their **Own file** tab — and reports updated, unchanged and failed counts.
- Manual ordering: drag projects and sections up/down in the management page tree, or use the Move up / Move down actions; the order is stored in the plugin database and used everywhere.
- Redesign the management page: a minimalist tree of projects and sections sits in the left sidebar — expand, select, and act through the ⋯ or right-click menu — while the main pane shows the selected section's details, its rules and the plugin settings. Compact archive list and tighter spacing.
- Export failure noise is cleaned up: deleted chats (404) drop their error rows, chats without an environment no longer record errors, and stale error rows older than an hour are pruned.
- Fix the folder browser of **Move project**: it never opened, because the request carried an undefined path that RPC validation rejected.
- Translate the new controls into all 11 interface languages.

## 0.3.5

- Project and section chats share one composer: the project control becomes a project/section tree with nested sections indented by depth, so a new chat can be bound to the project root or any nested section before sending. The chat-plus button on a project card and the project's new-chat button in the sidebar tree open it.
- Fix the project-root composer route failing to load: panel sub-paths are now URL-decoded, so `root:<host>` destinations resolve correctly.

## 0.3.4

Stable release of the 0.3.4 preview series: it contains everything from 0.3.4-rc.1 through 0.3.4-rc.4 listed below.

- Tighten sidebar spacing: projects sit on a compact list instead of a 20px gap, and an expanded project keeps a smaller separation from the next one.
- Right-click a project or section heading to open the same menu as the ellipsis button.
- Delete a project from the tree menu or the management page.
- Choose **Leave files in place** (default) or **Move files to the archive** next to the project folder.
- BB chats of that project are removed; Git remotes and other machines are not deleted. Archiving files is refused when the folder is also another project's section.

## 0.3.4-rc.3

- Rename chats inline from the context/ellipsis menu or by double-clicking the title. Enter or blur saves through the native BB rename action; Escape cancels.
- Failed drag/drop reports a short notice without reopening the destination picker.
- Explicit Move action opens a collapsible folder tree with destination selection and Move/Cancel buttons.

## 0.3.4-rc.2 (included in rc.3)

- Share a compact BB-style folder browser between project and section dialogs, adapting BB RemotePathBrowser layout.
- Create folders on the selected device without leaving the picker.
- Confirm empty-folder deletion; preserve nonempty folders, symlinks, and registered project/section folders.
- Translate new controls into all 11 supported languages.

## 0.3.4-rc.1

- Share the chat action menu between right-click and the ellipsis button.
- Move existing chats through a section picker or drag and drop, with durable storage-move recovery.
- Requires the companion BB native directory-update API; unsupported servers leave chats and files unchanged.

## 0.3.3

Show the project and nested section hierarchy in the existing project label of created chats. Labels are scoped to each conversation and restored on unload.

## 0.3.2

Integrate the destination tree into the existing project-control position beneath the composer, removing the extra selector and path block.

## 0.3.1

Add a hierarchical project/section destination picker and show the selected working path above the native composer. Fix section chat creation with the native project-checkout environment provider. Preserve composer selections, enforce the section device and directory, and display submission errors without clearing the draft.

## 0.3.0

Move an entire project directory on the same host and volume, including hidden files, rules, sections and archives. Keep existing chat paths working through a compatibility link. Journal interrupted moves for retry, update project/section/archive paths and block active-work relocation. Add translated move dialogs in all 11 languages.

### Interface

Move sorting into the project/section three-dot menu and make show-all controls compact single-line buttons.

## 0.2.1

Activity, alphabetical and creation-date sorting; configurable per-list chat limit (default 10); independent show-all controls. List settings are translated into all 11 interface languages.

## 0.2.0

First public release: real project sections, per-section chats and working rules, device-aware creation, hidden history snapshots, journaled archive/restore, and interface in 11 languages with English as the default.

## 0.1.0

Local prototype.
