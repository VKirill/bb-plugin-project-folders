# Projects & Sections for BB

[![BB](https://img.shields.io/badge/BB-%3E%3D0.51-blue.svg)](https://getbb.app)
[![Plugin SDK](https://img.shields.io/badge/Plugin%20SDK-%3E%3D0.6.216-green.svg)](https://getbb.app)
[![BB Marketplace](https://img.shields.io/badge/BB%20Marketplace-project--folders-6366f1.svg)](https://getbb.app/marketplace/project-folders)
[![Languages](https://img.shields.io/badge/Languages-11-8b5cf6.svg)](#built-for-scale--11-languages--cross-os-sync)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub release](https://img.shields.io/github/v/release/VKirill/bb-plugin-project-folders?color=orange)](https://github.com/VKirill/bb-plugin-project-folders/releases)

> The essential workspace upgrade for BB. Turn BB's flat chat list into a folder-backed tree of projects, sections, and groups across all connected devices — with per-section `AGENTS.md` rules, pinned models and agents, an inline Needs attention tray, multi-select drag-and-drop, hierarchical notifications, optional local message timestamps, restorable archives, and 11 UI locales.

[Русский](README.ru.md) · [BB Marketplace](https://getbb.app/marketplace/project-folders) · [Releases](https://github.com/VKirill/bb-plugin-project-folders/releases) · [Documentation](docs/overview.md) · [Report an issue](https://github.com/VKirill/bb-plugin-project-folders/issues)

![Projects & Sections — folder-backed sidebar for BB with Tree/Machines/Chats switcher, inactive section folding, PR badges, context usage rings, and footer Needs attention tray.](docs/images/chat-list.webp)

---

**Shared file tabs** also show files opened from chat storage in other active chats of the same project and environment. Previews use the original host path. No files are copied. Attachments stay local. With sharing enabled, use `bb project-folders pull-file-tabs <thread-id>` to refresh one chat.

## Why Projects & Sections is a must-have for BB

BB organizes threads by project. Once you manage monorepos, client workspaces, multiple services, research folders, and several connected machines, a flat list quickly turns into noise — and every new chat opens in the project root even when the task belongs in a nested subdirectory.

**Projects & Sections** gives BB a real filesystem-backed workspace structure:

```text
Workspace                         Project (root folder)
├── Quarterly planning            Chat in project root
├── research/                     Section = real folder on disk
│   └── Compare vendor APIs       Agent runs inside research/
└── core-app/                     Section with its own AGENTS.md & model
    ├── Auth refactor             Agent runs inside core-app/ (or Git worktree)
    └── design-ui/                Nested section
        └── Audit token spacing   Agent runs inside core-app/design-ui/
```

- **Every agent starts in the right folder.** Creating a chat inside a section launches the coding agent directly in that folder (or an isolated Git worktree).
- **Rules live beside the code.** Maintain per-section `AGENTS.md` and `CLAUDE.md` templates without touching your handwritten notes above the managed block.
- **Zero sidebar clutter at scale.** Idle sections auto-collapse, long-inactive sections fold behind **Show sections (N)**, quiet chats can auto-archive, and finished work archives cleanly with one-click restore.
- **Built for daily multi-agent work.** Track failed, waiting, and unread threads from the footer **Needs attention** dropdown, multi-select chats for **Bulk Reply** or batch moves, and mute noisy folders with hierarchical notifications.

---

## Install

Install from the **[BB Marketplace](https://getbb.app/marketplace/project-folders)** or run:

```sh
bb plugin install https://github.com/VKirill/bb-plugin-project-folders.git --yes
```

Then:

1. Select **Projects & Sections** as your BB sidebar thread list if BB does not activate it automatically.
2. Open **Projects & Sections** from plugin navigation or **Manage sections** at the bottom of the sidebar.
3. Click **New project** to bind an existing folder or create a new one on any connected device.

---

## Feature tour

### Sidebar tree, view switcher & Needs attention tray

- **Create a project group from the sidebar:** Right-click **New project** or use a project's right-click or ellipsis menu. Choose **New project group** to create an empty top-level group without moving any projects. Use a group's own menu to add a child subgroup; nested groups inherit hiding and notification rules unless a subgroup explicitly overrides them.
- **Nested project groups, real folders & logical groups:** Organize projects inside groups and subgroups (Work, Clients, Personal) with their own icons, colors, hide toggles, and cascading notifications, nest real folder sections to any depth on disk, or group sections across paths and machines without moving files.
- **Opt-in View Switcher (`Tree`, `Machines`, `Chats`):** Keep the classic folder tree untouched by default, or enable **Show view switcher in sidebar** under **Chat list** settings to switch instantly between folder view, machine-grouped view, and a flat list of the 30 newest active chats (with nested sub-chats and **Show all**).
- **Smart folding & auto-collapse:** Idle sections collapse automatically (2 hours by default), and inactive sections fold behind **Show sections (N)** based on inactivity days and/or per-level section limits — while always keeping sections with open, unread, pinned, waiting, or running threads visible.
- **Live search, filters, and folding:** Search project, group, section, and chat names in any sidebar view. Turn on **Unread**, **Working**, and **Pinned** together to see matching chat branches without duplicates. **Collapse all** and **Restore previous state** manage the current view without erasing later edits in other views.
- **Footer Needs attention tray:** A live urgency-colored bell badge in BB's sidebar footer opens an upward dropdown over your current chat showing failed, waiting, and finished unread threads with each chat's **Project / Section** path, relative timestamp, and **Mark all as read**.
- **Native BB 0.52 row indicators & collapsed status rollups:** Supports mention titles, PR/branch metadata lines (enabled by default with a Chat list toggle), provider logos + context-usage rings, draft dots, queued-message icons, command shortcut pills, and split mini-maps across all three row styles. Collapsed sections, projects, groups, and machines show compact status icons (folding extra states into a `+N` counter so narrow titles stay legible) for failed, queued, waiting, working, unread, unsent-draft, and flagged chats.
- **Optional message timestamps:** Show local times above user messages, agent replies, or both. Choose a 12- or 24-hour clock and optional seconds; hover a timestamp for the full date. The feature is off by default.
- **Nested child chats & windowing:** Forks and child threads indent cleanly beneath their parent; folding a branch preserves unread/running/error/input markers, and large trees render smoothly with windowed rows and feature-tested pagination.

---

### Visual hierarchy, presets & multi-machine grouping

![Visual Hierarchy — 4 appearance presets, adaptive colors, automatic OS/device icons, and device-grouped project tree.](docs/images/appearance.webp)

- **4 built-in presets & per-level styling:** Switch between **Default**, **Monochrome**, **By Level**, and **By Project**, or customize every depth (`Projects`, `Level 1`, `Level 2`, `Level 3+`) with native BB icons, emoji, 12+ light/dark-adaptive colors (or custom hex), and 4 fills (none, icon badge, left stripe, row background).
- **Per-item overrides with cascading inheritance:** Give any project, section, or group its own icon, color, fill, chat sort order, and visible chat limit — optionally cascading down to nested sections.
- **Group projects by machine:** Turn on **Chat list → Tree view → Group projects by machine** to view every project copy under its host. Devices display automatic OS and hardware icons by default while honoring custom overrides, with per-device sorting, chat limits, starting folders, and launch defaults.
- **Git hosting links:** Link repositories directly from the sidebar for GitHub, GitLab.com, Bitbucket, or custom self-hosted Git servers and SSH aliases with built-in or uploaded SVG/PNG icons.

---

### Folder-scoped AGENTS.md rules, pinned models & worktrees

![Rules & Defaults — managed AGENTS.md blocks, per-section model and permission pinning, and isolated Git worktrees.](docs/images/agents-rules.webp)

- **Safe managed `AGENTS.md` & `CLAUDE.md` blocks:** Auto-generate project and section templates strictly between `<!-- bb-project-folders:agents:start -->` and `<!-- bb-project-folders:agents:end -->`. Your handwritten instructions above the markers are never altered, and any folder can switch to **Custom template** or **Custom file** (direct editing).
- **One-shot startup instructions:** Attach a kickoff request to the first message of every new chat in a project or section without writing it to disk.
- **Inherited execution defaults:** Pin **Provider & Model** (with reasoning effort and service tier), **Permission mode** (`accept-edits`, `auto`, `full`), and — when [CLI Agents](https://github.com/VKirill/bb-plugin-cli-agents) is installed — the **Session agent** (Claude Code, Codex, OpenCode) at plugin, project, or section level. Each group inherits independently and seeds the composer without locking it.
- **Native BB New thread integration:** The section tree integrates directly into BB's native New thread project chip and **Project section** environment picker (including **Hand off to new thread**). Choose **Folder mode** or an isolated **Git worktree**, and manage BB 0.51+ **Working folders** right from the project card.
- **Optional new chat dialog:** Enable **Open new chats in a dialog** under **Tree view** to compose and start a new chat from the sidebar tree or management panel without leaving your current conversation. Drafts, destinations, models, reasoning, service tiers, permissions, and supported Git branches are saved per project and restored when reopening.
- **Optional session context filtering:** On BB builds exposing `experimental_vkSessionPolicy`, narrow BB plugins, skills, MCP servers, and CLI plugins per plugin, project, or section.

---

### Batch control, drag-and-drop & hierarchical notifications

![Batch Control — sidebar multi-select, batch drag-and-drop, native BB context menu with Bulk Reply and Copy @thread:ID, and folder-level muted notifications.](docs/images/batch-workflow.webp)

- **Multi-select & pointer drag-and-drop:** Select ranges with `Shift + click` or toggle individual chats with `Shift + Cmd/Ctrl + click` while keeping `Cmd/Ctrl + click` for splits. Drag 1 or N selected chats onto any section or project root inside the sidebar, or drag outside the sidebar to open a split or insert `@thread:` mentions into the composer.
- **Native BB context menu + quick actions:** Right-click any chat or selection to open BB's native thread menu (including bulk actions and **Bulk Reply** on BB 0.52) enriched with **Copy `@thread:ID`**, **Insert into current chat**, and **Move to section…**.
- **Flag chats for later review:** Choose **Flag** or **Unflag** from the chat menu for one chat or a selection. The sidebar highlights flagged rows without changing read, pin, or sort state. Full backups include flags.
- **Names from the conversation (off by default):** Enable **Settings → Chat names → Automatic names** and save a model to enable **Name from the conversation** in the chat menu. Both manual and automatic naming use a hidden chat and count against the model’s quota. Automatic naming runs after the first reply only for new chats that still have no title. BB does not identify who set a title, so any existing name is preserved. Failures stop after three attempts. Use **Restore previous name** to undo a change. Turn off other automatic renaming plugins, such as Retitle, before you use it.
- **Hierarchical notifications:** Set **Same as default / parent**, **All activity**, **Only when input is needed**, or **Muted** on any project, section, or group. Rules cascade to existing, new, and moved chats through BB's built-in `push-notifications` plugin while preserving lower-level overrides and per-chat choices, showing a subtle muted-bell icon beside silenced branches.
- **One-turn chat folder moves:** Moving a chat to another section on the same device moves both its tree placement and its `.bb/chats/<id>` history folder.

---

### Safe archives, auto-archive & portable exports

![Safe Archives — one-click restorable section archives, automatic archiving of quiet chats, and JSON + .bb-thread history exports.](docs/images/section-archive.webp)

- **Non-destructive section archives:** Archive a section together with all nested sections, files, and chats into `<project>/.bb/archive/sections/<archiveId>/folder`. Active chats block archiving, interrupted operations can be retried safely, and **Restore** returns everything to its original path without overwriting occupied folders.
- **Smart auto-archive for quiet chats:** Automatically archive idle or failed chats after `N` days of real conversation inactivity (ignoring simple opens or **Mark all as read**) while never touching pinned, nested, working, or waiting threads.
- **Automatic JSON + `.bb-thread` history export:** A durable background queue exports paginated JSON transcripts to `.bb/chats/<threadId>/` and writes a native `<threadId>.bb-thread` snapshot on archive or delete (`thread.delete_finalize`), restorable via `bb thread import`.
- **Clean or symlinked folder moves + live chat migration:** Relocate entire projects or sections on the same device and volume either with a compatibility symlink (default, so existing chats keep running immediately) or cleanly without a symlink (`Keep a symlink` off / `--no-symlink`). A **Links left after folder moves** card lets you batch-migrate active chats to the new path and safely remove leftover symlinks.
- **Opt-in prompt-cache keepalive:** Keep Anthropic prompt caches warm for pinned Claude chats on configurable schedules.

---

### Built for scale — 11 languages & cross-OS sync

![Built for Scale — 11 localized UI languages including RTL Arabic, macOS/Linux/Windows device support, and server-synced JSON settings.](docs/images/language.webp)

- **11 localized UI languages:** English, Russian, Spanish, French, German, Portuguese, Simplified Chinese, Japanese, Korean, Hindi, and Arabic (full RTL layout), including localized native BB chat menus and cache settings. The plugin signals BB-wide Russian translators to leave your chosen language intact.
- **Cross-platform multi-device support:** Manage projects across connected **macOS**, **Linux**, and **Windows** machines from a single sidebar. Windows sections work from any server OS (macOS, Linux, or Windows).
- **Server-synced settings & JSON backup:** Every setting except browser locale syncs across all devices and browser tabs in real time, with one-click JSON export and selective import.

---

## Capabilities at a glance

| Area | Highlights |
| --- | --- |
| **Projects, sections & groups** | Nested project groups (Work/Clients/Personal), real disk folders to any depth, logical folderless groups, off-tree & cross-device sections, drag-reorder |
| **Sidebar & navigation** | `Tree` / `Machines` / `Chats` switcher, inactive section folding, auto-collapse, optional message timestamps, windowed rendering, pagination |
| **Attention & notifications** | Footer **Needs attention** dropdown with urgency bell badge, hierarchical mute/filter modes per project/section/group |
| **Multi-select & DnD** | `Shift + click` / `Shift + Cmd/Ctrl + click`, batch move to sections, drag out to split/composer, Bulk Reply, `@thread:ID` |
| **Rules & defaults** | Managed `AGENTS.md` / `CLAUDE.md` blocks, startup prompts, inherited model/permissions/CLI Agents, Git worktrees, Working folders |
| **Appearance & Git links** | 4 presets, native BB icons & emoji, 12+ colors, 4 fills, auto OS/device icons, custom Git host/SSH icons |
| **Archive, export & cache** | One-click restorable section archives, smart chat auto-archive, `.bb/chats/` JSON + `.bb-thread` export, Claude cache keepalive |
| **Sync & localization** | BB server-synced settings, JSON export/import, 11 UI locales (incl. RTL Arabic), full CLI (`bb project-folders …`) |

---

## CLI commands

```sh
bb project-folders list [--project <project-id>]
bb project-folders create <project-id> <parent-id-or-dash> <name> <relative-path> [host-id]
bb project-folders rename <folder-id> <name>
bb project-folders project-group-create <name>
bb project-folders project-group-rename <group-id> <name>
bb project-folders project-group-delete <group-id>
bb project-folders project-group-assign <project-id> <group-id-or-dash>
bb project-folders group-create <project-id> <parent-id-or-dash> <name> [host-id]
bb project-folders group-delete <folder-id>
bb project-folders reparent <folder-id> <parent-id-or-dash>
bb project-folders move-section <folder-id> <absolute-path> [--no-symlink]
bb project-folders rules show|set <project-id> <folder-id-or-dash> [flags]
bb project-folders rules apply
bb project-folders place-chat <thread-id> <project-id> <folder-id-or-dash>
bb project-folders unplace-chat <thread-id>
bb project-folders move-chat <thread-id> <project-id> <folder-id-or-dash> <host-id>
bb project-folders archive <folder-id>
bb project-folders remove-section <folder-id> archive|unbind|purge
bb project-folders archives
bb project-folders restore <archive-id|file> [--merge]
bb project-folders backup [--out file]
bb project-folders copy-add|copy-remove <project-id> <host-id> [path]
bb project-folders path-set|path-remove <folder-id> <host-id> [path]
bb project-folders home-set <folder-id> <host-id>
bb project-folders delete-project <project-id> keep|archive
bb project-folders sync <thread-id>
```

---

## Requirements & limitations

- **BB 0.51.0 or later** (`bbPluginSdk >= 0.6.216`) with automatic runtime feature detection for BB 0.52 APIs (machine auto-icons, pagination, Bulk Reply, server-run `bb harness` chats).
- Connected **macOS**, **Linux**, or **Windows** devices with local-path project sources.
- **Windows notes:** Sections accept full Windows paths even when BB runs on Linux or macOS. Use **Remove from tree** to unbind a Windows section without deleting files; permanent deletion and moving of Windows project/section folders are currently unavailable.
- **Zero external dependencies:** No account, API key, paid subscription, or external server is required. All plugin data stays in your BB server SQLite storage; only UI language is stored in the browser.

---

## Documentation

- [Overview](docs/overview.md) · [Architecture](docs/architecture.md) · [Data model](docs/data-model.md) · [API & CLI](docs/api.md)
- [Project tree](docs/features/project-tree.md) · [Chat list](docs/features/chat-list.md) · [Starting chats in sections](docs/features/section-chats.md) · [Agent rules](docs/features/agent-rules.md)
- [Execution defaults](docs/features/execution-settings.md) · [Session context](docs/features/session-context.md) · [Appearance](docs/features/appearance-settings.md) · [Prompt cache keepalive](docs/features/cache-keepalive.md)
- [Archive & restore](docs/features/archive-and-restore.md) · [Devices & moves](docs/features/devices-and-moves.md) · [Chat history export](docs/features/chat-history-export.md) · [Language](docs/features/language.md)
- [Deployment](docs/deployment.md) · [Gotchas](docs/gotchas.md) · [Decisions](docs/decisions.md)

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
```

See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
