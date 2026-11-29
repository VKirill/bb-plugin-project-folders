---
name: project-folders
description: Create, organize, rename, move, archive, or restore BB projects, sections, and groups; configure per-section AGENTS.md rules, multi-device paths, chat placement, history exports, and plugin backups via the bb CLI. Use when asked to manage BB project/section hierarchy, set project or section rules, move or file chats between sections, or archive/restore sections. Do not use for ordinary coding or file work inside a workspace.
---

# Projects & Sections

Manage BB's project tree, sections, groups, rules, chat placement, and archives through the `bb` CLI. All `bb project-folders` commands print JSON (passing `--json` is accepted and ignored by positional parsing).

## 1. Resolve IDs first

```sh
bb status                                         # current project and thread IDs
bb project list --json                            # all BB projects
bb machine list --json                            # connected hosts (hostId)
bb project-folders list --project <project-id>    # sections and roots for one project
```

Use `-` for `<parent-id-or-dash>` or `<folder-id-or-dash>` to target the project root. Always quote names and paths containing spaces.

## 2. Quick command reference

```sh
# Create a new BB project (core CLI)
bb project create --name "<name>" --root "<abs-path>" --machine <host-id> --json

# Create a section (relative to parent, or an absolute path on the host)
bb project-folders create <project-id> <parent-id-or-dash> "<name>" "<path>" [host-id]

# Rename a section or group; create/delete folderless groups; change tree parent
bb project-folders rename <folder-id> "<new-name>"
bb project-folders group-create <project-id> <parent-id-or-dash> "<name>" [host-id]
bb project-folders group-delete <folder-id>
bb project-folders reparent <folder-id> <parent-id-or-dash>

# Read, update, or apply AGENTS.md rules
bb project-folders rules show <project-id> <folder-id-or-dash>
bb project-folders rules set <project-id> <folder-id-or-dash> --mode custom --template "<markdown>"
bb project-folders rules apply

# File or move a chat; export its history
bb project-folders place-chat <thread-id> <project-id> <folder-id-or-dash>
bb project-folders unplace-chat <thread-id>
bb project-folders move-chat <thread-id> <project-id> <folder-id-or-dash> <host-id>
bb project-folders sync <thread-id>

# Archive, remove, or restore a section
bb project-folders archive <folder-id>
bb project-folders remove-section <folder-id> archive|unbind|purge
bb project-folders archives
bb project-folders restore <archive-id>
```

## 3. Guardrails

- **Rules belong to `rules set`, not manual edits.** When asked to write or change project/section `AGENTS.md` rules, use `bb project-folders rules set`. Editing the managed block by hand leaves the plugin's record on **Default**, so the next `rules apply` overwrites your changes.
- **Confirm destructive actions.** Never run `delete-project` or `remove-section <id> purge` without explicit user confirmation. Never `purge` a shared folder, an external folder, or one containing another BB project — use `unbind`.
- **Never fall back across devices.** Each project copy and section path is pinned to a specific `hostId`. If a host is offline or has no copy, report it instead of silently targeting another machine.
- **Wait for idle chats before moves or archives.** Active turns and queued messages block project moves, section moves, and section archives.

## 4. Read only the reference you need

- [references/sections-and-projects.md](references/sections-and-projects.md) — creating projects/sections/groups, shared & external paths, multi-device copies (`copy-add/remove`, `path-set/remove`, `home-set`), moving section folders (`move-section`), archiving/removing/restoring sections, deleting projects, and what is configured in the UI.
- [references/rules.md](references/rules.md) — rule modes (`default`, `custom`, `own-file`), inheritance, custom rules (`file`/`session`/`both`), startup instructions, and writing effective section rules.
- [references/chats-and-storage.md](references/chats-and-storage.md) — filing vs moving chats (`place-chat` vs `move-chat`), chat history export (`sync`), and plugin data backup/restore (`backup`, `restore`).
