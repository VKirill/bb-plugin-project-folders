# Projects & Sections

Projects & Sections is a BB plugin that organizes project chats into sections backed by folders on connected devices. It also provides per-place rules and chat defaults, section archives, automatic archiving of quiet chats, history exports, appearance controls, optional session-context filtering and opt-in prompt-cache keepalive for pinned Claude chats.

## Install

```sh
bb plugin install https://github.com/VKirill/bb-plugin-project-folders.git --yes
```

In BB, choose Projects & Sections as the sidebar thread list if it is not selected automatically. Open the management page to create a project.

To see each project copy under its device, turn on **Chat list → Tree view → Group projects by machine**. Devices display automatic OS and device-type icons by default while keeping custom appearance overrides. The **Machines** section lets you link project copies and set each device’s appearance, chat sorting and limits, starting folder, and launch defaults. New chats inherit device defaults from the machine that will run them.

Select multiple chats in the sidebar with `Shift + click` (range) or `Shift + Cmd/Ctrl + click` (toggle), while `Cmd/Ctrl + click` keeps opening splits. Drag one chat or a selected batch onto a section/project root inside the sidebar, or drag out of the sidebar to open a split or insert `@thread:` mentions into the chat composer. Right-clicking opens BB's native thread menu (including bulk actions and Bulk Reply on BB 0.52) with **Copy `@thread:ID`**, **Insert into current chat**, and section move controls.

Chats started from a project or section preserve the session options and service tier selected in BB’s native composer. Session-option controls depend on the BB version and provider; older BB versions can continue creating chats without them.

When a section starts a chat in a new Git worktree, BB uses an isolated copy of the project and the chat still appears in the section. In folder mode, the chat works in the section folder.

On BB 0.51.0 and later, open **Working folders** in the project card to view the root and add or remove additional folders on the selected device. BB shares the additional folders with project and section chats; a section keeps its own workspace. The tab edits the same saved list as BB's native project settings. BB does not allow registering folders inside the project root separately.

Forks and child chats appear beneath their parent in the same project or section. Each level is indented 12 px under its parent by default; the arrows, guide lines and icons of chats and sections share columns. In Classic style, only running chats and chats that need input show a dot. Use the arrow to fold a branch; its hidden count and status markers keep unread replies, running work, input requests and failures visible. Recent activity and pinned chats promote the whole branch. Short lists count visible rows, with important chats and their parents kept reachable; **Show all** or an explicit branch expansion reveals more. Folding is remembered in this browser and never changes chat relationships.

Under **Thread status display**, choose **Provider, status, and context** to keep provider icons beside chat titles and show status at the end of each row. When BB reports context usage, a ring shows how much the chat is using. All three row styles render native mention titles, optional metadata lines (PR/branch badges, on by default), draft dots, plugin row statuses, command shortcut pills, and split mini-maps. A folded branch still shows the most important status among the parent and its hidden chats, without showing the parent’s context usage for a hidden chat.

Requires **BB 0.51.0 or later** (`bbPluginSdk >= 0.6.216`), with soft feature detection for BB 0.52 APIs (machine auto-icons, sidebar pagination, Bulk Reply, and server-run `bb harness` chats). Chat history is exported as JSON pages into `.bb/chats/<threadId>/`, and archiving or deleting a chat also writes a native `<threadId>.bb-thread` file (restorable via `bb thread import`).

On Windows devices, section session-context rules match Windows workspace paths even when BB runs on Linux or macOS. To remove a Windows section, use **Remove from tree** to keep its files; permanent deletion of Windows section folders is unavailable. Moving project folders works only on macOS and Linux devices.

In **Git hosting services**, configure links from the sidebar to your repositories. GitHub, GitLab.com and Bitbucket are preconfigured. Add your own Git server or SSH alias and choose a built-in icon or upload an SVG or PNG. Finding repository links does not contact the hosting service. The optional visibility check is limited to direct remotes on the supported public services.

## Documentation

- [Overview](docs/overview.md) — purpose, stack and starting points.
- [Architecture](docs/architecture.md) — runtime parts and BB integration.
- [Features](docs/features/project-tree.md) — user-facing capabilities.
- [Chat list](docs/features/chat-list.md) · [Starting chats in sections](docs/features/section-chats.md) · [Agent rules](docs/features/agent-rules.md)
- [Execution defaults](docs/features/execution-settings.md) · [Session context](docs/features/session-context.md) · [Appearance](docs/features/appearance-settings.md)
- [Prompt cache keepalive](docs/features/cache-keepalive.md)
- [Archive and restore](docs/features/archive-and-restore.md) · [Device copies and moves](docs/features/devices-and-moves.md) · [Chat history export](docs/features/chat-history-export.md) · [Language](docs/features/language.md)
- [API](docs/api.md) — RPC, host operations and CLI commands.
- [Data model](docs/data-model.md) — plugin-owned storage.
- [Deployment](docs/deployment.md) — installation and development commands.
- [Gotchas](docs/gotchas.md) — constraints and failure behavior.
- [Decisions](docs/decisions.md) — implementation choices supported by code and history.

The interface, including the pinned-chat cache settings, is available in English, Russian, Spanish, French, German, Portuguese, Simplified Chinese, Japanese, Korean, Hindi and Arabic (`i18n.tsx:13-37`). The plugin asks BB-wide Russian translators to leave its selected language unchanged.

See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
