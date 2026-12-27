# Projects, sections, groups, devices, and archives

## Projects

On a Windows device, use the **Drive** selector in the folder picker to open another drive. The list comes from the selected device. Physical relocation of an existing project with its files is currently unavailable on Windows; on macOS and Linux it requires a destination on the same volume.

BB trims whitespace at the ends of project paths. The plugin rejects these paths before creating, adopting or moving a project folder. A space inside the path, as in `/dest/ Work`, is preserved.

Create a new project through BB's core CLI (do not mutate an existing project's roots just to organize sections):

```sh
bb project create --name "<name>" --root "<abs-path>" --machine <host-id> --json
```

A project can have one working copy per connected device:

```sh
bb project-folders copy-add <project-id> <host-id> "<abs-path>"
bb project-folders copy-remove <project-id> <host-id>
```

- `copy-remove` refuses to remove the last copy or a copy that still has sections or chats in the tree.
- Delete a project only on explicit user request:

```sh
bb project-folders delete-project <project-id> keep|archive
```

`keep` leaves directories on disk and deletes the BB project and its chats. `archive` moves each local project source to `<parent>/.bb/archive/projects/<id>/folder` on that host first; it refuses if a source is another project's section or contains another project.

## Sections

```sh
bb project-folders create <project-id> <parent-id-or-dash> "<name>" "<path>" [host-id]
```

- `-` creates the section directly under the project root.
- `<path>` can be:
  - a relative path inside the parent section or project folder (created if missing, registered without overwriting if it already exists);
  - an absolute path on the host outside the project (for example a website directory on a server);
  - the project folder itself, or a path already used by another section (multiple sections may share one folder).
- The path must not overlap another BB project.
- Passing `[host-id]` targets that project's source on another device where the project has a copy.

### Multi-device section paths

A section can have its own directory on each connected device:

```sh
bb project-folders path-set <folder-id> <host-id> "<abs-path>"
bb project-folders path-remove <folder-id> <host-id>
bb project-folders home-set <folder-id> <host-id>
```

`home-set` promotes that device's copy to the section's home while keeping the previous home as an additional copy.

### Renaming, groups, and reparenting

```sh
# Rename display label only (does not rename the directory on disk)
bb project-folders rename <folder-id> "<new-name>"

# Create or delete a folderless group (organizes sections in the tree; has no directory or rules)
bb project-folders group-create <project-id> <parent-id-or-dash> "<name>" [host-id]
bb project-folders group-delete <folder-id>   # group must have no children

# Move a section or group under another parent in the tree (no files moved)
bb project-folders reparent <folder-id> <parent-id-or-dash>
```

`reparent` keeps folder containment unchanged for normal nested sections (for example moving a root-level section into a root-level group and back). External/detached sections can be placed under any group or section of the same project.

### Moving or re-linking a section directory

```sh
bb project-folders move-section <folder-id> "<absolute-path>"
```

- Stays inside the project folder on the same host and cannot land inside another section or registered path.
- If the destination does not exist, the section directory (including hidden files and chat exports) moves there.
- If the destination already exists while the recorded path is missing, the section re-links to it (repairs a folder renamed outside BB).
- The old path becomes a compatibility symlink for existing BB environments — do not delete it while chats still point there.
- If a move is interrupted, repeat the exact same `move-section` command to finish it.

## Archive, remove, and restore sections

```sh
bb project-folders archive <folder-id>
bb project-folders remove-section <folder-id> archive|unbind|purge
bb project-folders archives
bb project-folders restore <archive-id>
```

- `archive` (and legacy alias `forget`) moves an internal, unshared section tree to `<project-source>/.bb/archive/sections/<archive-id>/folder`, writes a manifest, and archives its chats. External or shared sections keep their files in place.
- `unbind` removes the section from the tree and archives its BB chats while leaving all files on disk untouched.
- `purge` deletes the section's chats and deletes the directory on disk (refused for shared, external, or project-overlapping paths). Ask the user before running `purge`.
- `restore <archive-id>` restores the section to its original path and unarchives its chats; it never overwrites an occupied destination. Restore a parent section first if it was archived too.
- Retry an interrupted archive with `archive <folder-id>` or an interrupted restore with `restore <archive-id>`.

## Configured in the BB UI (no CLI equivalent)

In the main sidebar tree, drag a project, project group, section or folderless group to a row edge to reorder it. The center of a compatible group accepts members. Drag a grouped project to **No group (top level)** to ungroup it. Section moves preserve disk paths and folder containment. Press Escape to cancel.

Drag one or more chats onto another chat or a project, section or project group heading. These placements affect the sidebar only. They are stored separately from workspace assignments and native BB sections. Active chats keep running in their original project and folder. Use **File back where it works** to clear the placement. The chat menu's **Move to section…** action can change the working directory within the original project.

These settings live in the Projects & Sections management page and section/project cards:

- Manual ordering of projects and sections.
- Icons, colors, and chat-list display preferences.
- Per-place execution defaults (provider, model, reasoning level, permission mode, native agent).
- Per-place session context filters (which BB plugins, skills, MCP servers, and native CLI plugins load in new sessions).
- Project physical relocation (**Move** action on the project card).
