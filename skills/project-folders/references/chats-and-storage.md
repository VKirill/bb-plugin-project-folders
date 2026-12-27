# Chats, history export, and plugin backups

## Filing vs moving a chat

Each chat has a working directory (its BB environment) and a place in the sidebar tree.

### Sidebar drag and drop

Drag-and-drop uses the `sidebar_place` RPC. Pass `threadIds` and a `target` with `kind` and `id`. A target kind of `project` names a BB project, `folder` names a project section or folderless group, and `group` names a project group at any depth. A null target clears the sidebar override. The `list` RPC returns overrides in `sidebarPlaces`. These placements do not change a chat's real project, environment, exports or native BB section.

### File a chat in the tree (workspace unchanged)

```sh
bb project-folders place-chat <thread-id> <project-id> <folder-id-or-dash>
bb project-folders unplace-chat <thread-id>
```

- `place-chat` changes only where the chat appears in the tree; its working folder and running environment do not change.
- Any section or group of the same project is valid, including one on another device; `-` files the chat under the project root.
- `unplace-chat` removes the manual placement so the chat returns to the section matching its working folder.

### Move a chat's working folder

```sh
bb project-folders move-chat <thread-id> <project-id> <folder-id-or-dash> <host-id>
```

- Relocates an idle chat's working directory and its exported history to the target section (or project root with `-`) on the same host.
- Requires BB's core directory-update API; fails if the chat is active or queued.
- A chat cannot change machines; for a destination on another device, use `place-chat` instead.

## Chat history export

BB keeps the canonical conversation in its own database. Projects & Sections maintains an automatic read-only export inside the chat's workspace at `<workspace>/.bb/chats/<thread-id>/`:

- `thread.json` — chat metadata.
- `history/index.json` — active snapshot ID and page count (newest first).
- `history/<snapshot>/page-NNNNN.json` — paginated timeline snapshots.

Exports run automatically in the background on thread creation, idle, and archive, skipping unchanged snapshots. Attachment binaries stay in BB's storage. Do not manually edit `thread.json` or `history/`.

Trigger or retry an export on demand:

```sh
bb project-folders sync <thread-id>
```

## Plugin backup and restore

Export all durable plugin metadata (sections, groups, rules, placements, execution defaults, session policies, preferences, styles) to JSON:

```sh
bb project-folders backup --out /abs/path/project-folders-backup.json
# Omit --out to print JSON to stdout.
```

Restore from a backup file:

```sh
# Replace all plugin tables with the backup contents
bb project-folders restore /abs/path/project-folders-backup.json

# Merge backup rows without overwriting existing local entries
bb project-folders restore /abs/path/project-folders-backup.json --merge
```

Restore refuses to run while any project move, section move, or section archive is in progress.
