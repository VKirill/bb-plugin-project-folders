# Visual Styles (Color Hierarchy) & Standardized `.gitignore`

## 1. Visual Styles (`Style` / `Стиль` tab & RPC)

Every project, section, and folderless group has an inline **Style (`Стиль`)** tab right next to **Rules / Provider / Session Context** in the details panel (and via the item's `⋯` → **Appearance** dialog).

### Style schema (`item_style_save`)

Keys:
- Project: `p:<project-id>`
- Section or group: `f:<folder-id>`

Fields (`style` object, or `null` to reset to inherited defaults):
- `icon`: `"icon:<Name>"` (from BB's native `@hugeicons/core-free-icons` set) or `"emoji:<char>"`.
- `color`: 6-digit hex `"#rrggbb"` or palette token (`gray`, `red`, `orange`, `amber`, `green`, `teal`, `cyan`, `blue`, `indigo`, `violet`, `pink`, `rose`).
- `fill`: **must be strictly one of**:
  - `"none"` — colored icon only
  - `"badge"` — tinted icon badge (recommended for top-level projects/cabinets)
  - `"stripe"` — colored left accent stripe + colored icon (recommended for shelf groups)
  - `"row"` — soft full-row tint + colored icon
- `cascade`: `true` to make nested sections inherit this color/icon unless they define their own style.
- `sort`: `"activity" | "title" | "created"` (per-item chat sort override).
- `limit`: `1..100` (per-item visible chat count override).
- `hidden`: `true` to hide a project/section from the sidebar tree without deleting chats or files.

### Popular native BB icon names (`icon:<Name>`)

- **Folders:** `Folder`, `Folder01`, `Folder02`, `FolderOpen`, `FolderLibrary`, `FolderCode`, `FolderCloud`, `Layers`, `Archive`, `Inbox`
- **Work & Products:** `Rocket`, `Briefcase`, `Building`, `Store`, `Target`, `Dashboard`, `Kanban`, `Idea`, `Award`, `Flag`
- **Dev & Infra:** `Puzzle`, `Wrench`, `Code`, `Terminal`, `Database`, `Server`, `Cloud`, `GitBranch`, `Api`, `Cube`, `Package`, `Phone`, `Globe`, `Shield`, `Key`
- **AI & Content:** `Sparkles`, `AiBrain`, `Bot`, `Robot`, `MagicWand`, `Camera`, `Image`, `Video`, `Pen`, `News`, `Palette`, `Book`, `Mic`
- **Marketing & Social:** `Megaphone`, `ChartLine`, `Search`, `Telegram`, `Instagram`, `Youtube`, `Users`, `User`, `Mail`, `Chat`
- **Finance & Games & Lab:** `Money`, `Coins`, `Dollar`, `Diamond`, `Crown`, `Game`, `Beaker`, `TestTube`, `Fire`, `Zap`, `Star`, `Heart`, `Tag`, `Pin`

### RPC examples

```sh
# Read global preferences and all per-item styles
bb plugin rpc call project-folders prefs_get

# Style a project cabinet with cascading color + badge
bb plugin rpc call project-folders item_style_save '{"key":"p:proj_9tzjyzsumb","style":{"icon":"icon:Rocket","color":"#10b981","fill":"badge","cascade":true}}'

# Style a shelf group with left accent stripe + cascade
bb plugin rpc call project-folders item_style_save '{"key":"f:<group-id>","style":{"icon":"icon:Search","color":"#10b981","fill":"stripe","cascade":true}}'

# Reset an item back to inherited defaults
bb plugin rpc call project-folders item_style_save '{"key":"f:<folder-id>","style":null}'
```

---

## 2. Standardized `.gitignore` Automation

Available in **Settings → `.gitignore` template** (`Шаблон .gitignore`).

### Behavior
- **Create `.gitignore` on new project (`createOnProject`, default `true`):** automatically writes the template when a project or project copy is created.
- **Create `.gitignore` on new section (`createOnSection`, default `false`):** enable when sections inside a project are standalone Git repositories.
- **Merge into existing `.gitignore` (`mergeExisting`, default `true`):** maintains a marked block `# bb-project-folders:gitignore:start ... # bb-project-folders:gitignore:end` without overwriting project-owned rules. Disable to skip directories that already have a `.gitignore`.
- **Standard template (`github/gitignore` + BB/AI state):** covers OS/IDE metadata, `.env*` & keys (preserving `.env.example`/`.env.template`), Node/Python/Rust dependencies & build outputs, logs/temp, and local BB/agent directories (`.bb/`, `.ai-factory/`, `.repowise/`, `.gitnexus/`, `.worktrees/`, `.agents/runs/`, `.claude/settings.local.json`, `.claude/worktrees/`).

### RPC examples

```sh
# Inspect current .gitignore automation config
bb plugin rpc call project-folders gitignore_get

# Enable for both projects and sections
bb plugin rpc call project-folders gitignore_save '{"createOnProject":true,"createOnSection":true,"mergeExisting":true,"template":"..."}'

# Apply managed block across all connected projects/sections matching enabled toggles
bb plugin rpc call project-folders gitignore_apply_all
```

## Git hosting icons

In plugin settings, open **Git hosting services** to edit the list of remote hosts and sidebar icons. GitHub, GitLab.com and Bitbucket are initially present. Each entry maps the Git remote hostname or SSH alias to a browser base URL, a service type and an icon from the shared folder icon picker or an uploaded SVG/PNG (up to 20 KB). Existing HTTPS image URLs remain supported. Uploaded images are stored with plugin settings. SVGs cannot contain scripts or external resources. For example, an SSH remote `gitea:team/repo.git` needs host `gitea` and the Gitea server's browser URL. List additional SSH aliases in the same hosting entry, separated by commas. Entries pointing to the same web URL must share the same name, service type and icon. Saving or restoring the hosting list refreshes repository links. Importing an older appearance file leaves the hosting list unchanged. A remote icon URL is loaded by the browser. The optional visibility check only contacts the fixed public GitHub, GitLab.com and Bitbucket APIs for remotes that already refer directly to those services. Mapping a custom host or SSH alias to a public web address does not send its repository name to the public API.

Repository detection prefers the `origin` remote. If `origin` is absent, it uses the only named remote if it has a fetch URL. If several remotes exist without `origin`, no repository icon is shown because the choice is ambiguous.
