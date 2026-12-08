## What you get

A compact sidebar tree of projects, real folders and their chats. Child chats without a branch arrow leave more room for their title. A chat started from a section runs in that folder. Every heading has a new-chat button and a menu for sections, rules, appearance, sorting, rename, path and archive. Names turn bold over unread chats, inactive sections collapse after a set time (2 hours by default), and each list shows its newest chats up to your limit.

## Rules beside the work

New projects and sections of any depth get AGENTS.md from a template. The plugin writes only between its own markers at the end of the file and never touches your text above them. Each place can use the shared template, its own template or its own hand-written file. Custom rules go into AGENTS.md and an existing CLAUDE.md. A startup instruction adds a one-shot request to the first message of every new chat. Apply to existing sections rewrites every managed block at once.

## Provider, model and agent

The plugin, a project or any section can pin the provider and model with reasoning level and service tier, the permission mode and — with the CLI Agents plugin — the Claude Code, Codex or OpenCode session agent. Each group is inherited separately and the nearest place wins. The values are seeds: the composer opens with them filled in and its own pickers still decide that chat.

## Starting a chat from BB's own screen

The plugin puts the section tree into the New thread project chip and adds **Project section** to its environment picker, so a chat started there — or handed off to a new thread — begins in the section folder you pick. A line under the composer names that section.

## Your own look

Four ready-made styles: Standard, Monochrome, By level and By project. Per level, pick one of 118 icons or any emoji, one of 12 theme-aware colors or a custom color, and a fill: none, icon badge, left stripe or row background. Any project or section can have its own icon, color, fill, chat sorting and limit, optionally inherited by nested sections. Density and indent are adjustable. An optional compact chat style shows status icons instead of text badges.

## Archive and restore

Archive a section with nested sections, files and chats into a hidden folder inside the project. Restore returns everything to the original path and reopens the chats. Running chats block archiving, and restore never overwrites an occupied folder.

## Devices and moves

Keep one project on several connected machines and switch between them with device tabs. A section can have its own folder on each device, and several sections may share one path. Move a project or section folder, or re-link a section renamed outside BB; the old path stays as a link so existing chats keep working. Moves work within one device and disk volume. A chat moved into a section on its own device switches its working folder itself in one turn.

## Settings

The management page and the plugin page in BB settings share the same settings, stored on the BB server for every device and exportable as JSON. On BB 0.51.0 and later, the project card's **Working folders** tab edits BB's native list of extra folders for project and section chats. The interface comes in 11 languages.

## Requirements

BB 0.43.0 or later and connected macOS, Linux or Windows devices with local-path project sources. On BB 0.43.0–0.43.2 pick the section in the environment picker. An older BB stops the install with "no release … runs on this bb": update BB first. Sections accept full Windows paths even when BB runs on Linux or macOS. Removing a Windows section from the tree keeps its files; permanent deletion and moving of Windows section folders are unavailable. No account, API key or external service is needed. Chat history stays in BB; the plugin also exports it to a hidden .bb/chats folder in each section, which is not a full backup. Some BB interfaces this plugin uses are experimental.
