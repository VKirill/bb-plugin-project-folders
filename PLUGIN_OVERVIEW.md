## Why install Projects & Sections

Group BB projects, map sections to real folders, and inherit rules, models, permissions, and notifications down the tree. Find the right chat without switching projects or devices.

## Sidebar tree, view switcher & attention tray

- **Project groups & folders:** Create top-level groups from the sidebar without moving projects. Nest real folders to any depth or group sections across paths and machines without moving files.
- **View switcher (`Tree`, `Machines`, `Chats`):** Keep the classic tree by default, or enable the sidebar switcher for device-grouped and flat active-chat views.
- **Find chats and fold branches:** Search project, group, section, and chat names as you type. Use **Unread** and **Working** on their own or together to find whole chat branches without duplicates. Collapse or restore the sidebar in one click.
- **Zero clutter at scale:** Idle sections auto-collapse, inactive sections fold behind **Show sections (N)** while keeping open, unread, pinned, waiting, and active threads visible, and large lists window cleanly.
- **Footer Needs attention tray:** A live urgency-colored bell badge in BB's footer opens a dropdown of failed, waiting, and unread finished chats with project/section paths and **Mark all as read**.
- **Multi-select & drag-and-drop:** Select chats (`Shift + click` / `Shift + Cmd/Ctrl + click`), drag 1 or N chats into sections or out to splits/composer, and use BB's native menu with **Bulk Reply**, **Copy `@thread:ID`**, and **Insert into current chat**.
- **Native BB indicators:** Supports PR/branch metadata, context rings, draft dots, command pills, and split mini-maps across all three row styles.

## Per-section AGENTS.md rules & defaults

- **Managed `AGENTS.md` & `CLAUDE.md`:** Auto-write templates between plugin markers without touching your handwritten notes, or switch any section to its own file.
- **Startup instructions:** Append a one-shot kickoff prompt to new chats without editing files on disk.
- **Inherited defaults:** Pin provider, model, reasoning effort, service tier, permissions, and — with [CLI Agents](https://github.com/VKirill/bb-plugin-cli-agents) — the session agent per plugin, project, or section.
- **Native New thread picker:** Pick any section in BB's New thread project chip or **Project section** picker, with folder mode, Git worktrees, and BB 0.51+ **Working folders**.

## Multi-device trees, moves & notifications

- **Multi-machine & clean moves:** Link copies across macOS, Linux, and Windows with auto OS icons, clean or symlinked folder moves, and batch live-chat migration before symlink cleanup.
- **Visual hierarchy:** Pick 4 presets or set native BB icons, emoji, 12+ colors, fills, sorting, and limits per level, project group, project, or section, plus GitHub, GitLab, Bitbucket, and custom Git links.
- **Hierarchical notifications:** Set **All activity**, **Only when input is needed**, or **Muted** on any project group, project, section, or group to cascade down while keeping lower overrides.

## Safe archives, exports & 11 languages

- **Restorable archives:** Archive nested sections, files, and chats into a hidden folder and restore in one click without overwriting occupied paths, plus optional auto-archive.
- **Portable history:** Auto-export JSON pages to `.bb/chats/` plus native `.bb-thread` files on archive or delete (restorable via `bb thread import`).
- **Global & synced:** Server-synced settings with JSON backup, opt-in Claude prompt-cache keepalive, and 11 UI locales (including RTL Arabic).

## Requirements

Requires **BB 0.51.0+** (`bbPluginSdk >= 0.6.216`) with automatic BB 0.52 feature detection and macOS, Linux, or Windows devices with local-path sources. Windows paths work from any server OS; removing a Windows section keeps files, while permanent delete and moves on Windows are unavailable. No account, API key, or paid service is needed. Some BB APIs are experimental.
