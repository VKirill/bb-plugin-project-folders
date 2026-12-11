## What you get

A compact sidebar tree of projects, real folders and chats, with child chats indented under their parent. Select multiple chats (`Shift + click` / `Shift + Cmd/Ctrl + click`), drag 1 or N chats into sections or out to a split/composer, and use BB's native context menu with bulk actions, **Copy @thread:ID** and **Insert into current chat**. Section chats run in their folder or an isolated Git worktree. Headings include new-chat and section menus. Unread headings turn bold, idle sections collapse after 2 hours, and large lists window cleanly.

## Rules beside the work

New projects and sections of any depth get AGENTS.md from a template. The plugin writes only between its own markers at the end of the file and never touches your text above them. Each place can use the shared template, its own template or its own hand-written file. Custom rules go into AGENTS.md and an existing CLAUDE.md. A startup instruction adds a one-shot request to the first message of every new chat. Apply to existing sections rewrites every managed block at once.

## Provider, model and agent

The plugin, a project or any section can pin the provider and model with reasoning level and service tier, the permission mode and — with the CLI Agents plugin — the Claude Code, Codex or OpenCode session agent. Each group is inherited separately and the nearest place wins. The values are seeds: the composer opens with them filled in and its own pickers still decide that chat.

## Starting a chat from BB's own screen

The plugin puts the section tree into the New thread project chip and adds **Project section** to its environment picker, so a chat started there — or handed off to a new thread — begins in the section folder you pick. A line under the composer names that section.

## Your own look

Choose a preset or set your own icons, colors, fills, chat sorting and limits for projects or sections. Devices show automatic type/OS icons by default unless customized. Adjust density, indent, chat metadata lines (PR/branch badges) and provider/status/context rows. Under **Git hosting services**, link GitHub, GitLab.com, Bitbucket or your own server from the tree. Map SSH aliases and choose or upload repository icons.

## Archive and restore

Archive a section with nested sections, files and chats into a hidden folder inside the project. Restore returns everything to the original path and reopens the chats. Running chats block archiving, and restore never overwrites an occupied folder.

## Devices and moves

Group project copies by device in the sidebar. Set each device’s look, chat sorting and limits, starting folder, and launch defaults. A section can have its own folder on each device. Move or re-link folders on the same device and volume with a link at the old path. A chat moved into a section on its own device changes its working folder in one turn.

## Settings

The management page and the plugin page in BB settings share the same settings, stored on the BB server for every device and exportable as JSON. On BB 0.51.0 and later, the project card's **Working folders** tab edits BB's native list of extra folders for project and section chats. The interface comes in 11 languages.

## Requirements

BB 0.51.0+ (with soft BB 0.52 support) and connected macOS, Linux or Windows devices with local-path sources. Older BB versions stop install with "no release … runs on this bb": update BB first. Sections accept full Windows paths from any server OS; removing a Windows section keeps files, and permanent delete/move on Windows folders is unavailable. No account, API key or external service is needed. BB remains the canonical chat store; `.bb/chats` exports JSON pages and (on archive/delete) a `.bb-thread` file importable via `bb thread import`. Some BB APIs used are experimental.
