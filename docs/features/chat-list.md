---
title: Chat list and activity
type: component
created: 2026-09-27
updated: 2026-12-16
status: active
confidence: high
tags: [chat-list, activity, sidebar, nested-chats]
sources:
  - chat-list.ts
  - chat-tree.ts
  - thread-status.ts
  - src/modules/chat-list/ui/thread-status-icon.tsx
  - app.tsx
  - preferences.ts
---
# Chat list and activity

The sidebar groups BB chats by project and section, then draws forks and child chats below their parent. Relationships are read from BB; the plugin never reparents chats. The implementation is in [chat-tree.ts](../../chat-tree.ts) and [app.tsx](../../app.tsx).

## Branches and ordering

- A parent and child nest only inside the same displayed list. A missing, archived or cross-section parent leaves the child as a root in its own list.
- Every chat appears once, including duplicate input IDs, self-parent links and parent cycles. The first cycle member in incoming sort order becomes its displayed root.
- A pinned chat promotes its whole ancestor branch; pinned siblings stay first. Activity ordering uses the newest update, attention or creation timestamp anywhere in a branch. Title and creation ordering otherwise keep the existing sibling order.
- The title opens exactly that chat. The separate arrow folds its branch. Context menus, rename and drag and drop continue targeting the selected chat alone.

## Short lists and idle hiding

The configured limit of 1–100 counts only top-level (root) chats in the section or project. Subthreads stay folded by default when they attach to a parent chat and never consume the section limit, whether folded or expanded. Idle hiding applies to individual chats; a root remains visible while any descendant is kept visible.

Pinned, unread, busy and currently open chats bypass the short-list limit for their root (and for their ancestor chain once unfolded). The existing `isThreadBusy` visibility predicate includes attention indicators, so failures and input requests cannot disappear behind the age filter or root limit.

**Show all** reveals the remaining hidden root chats in that list and disables idle hiding for it, while keeping folded branches closed. Expanding an individual branch reveals its direct children without pushing other root chats out of the limit.

## Hidden counts and statuses

A branch with hidden descendants shows their count, excluding descendants already drawn elsewhere in that branch. Unread state remains visible. Actual execution and attention are resolved through the existing `threadStatus` helper: failures take priority over input requests, which take priority over running work. A completed unread result is not labelled as running.

In **Classic**, quiet rows have no placeholder dot. Running chats and chats that need input keep their indicators. In Classic and **Provider and status**, a folded branch switches between status words and accessible markers using its own width, not the viewport width. CSS container queries account for the row's own status and device badge.

In **Provider, status, and context**, the provider logo stays beside the title. The end of the row shows the chat status and a context-usage ring when BB supplies usage data. A folded branch shows the highest-priority status of the parent and its hidden descendants: failed, needs input, working, then unread. A status taken from a hidden chat does not show the parent’s usage. An expanded branch shows only the parent's own status, even when a nested branch is still folded. The hidden-chat count stays visible. On phones the open chat keeps its menu button next to the status. Animations stop when reduced motion is enabled.

Both styles use theme tokens for Pokecut and Default, and labels fall back to the locale dictionaries.

## Search, status filters and bulk folding

Search reveals matching projects, project groups, sections, and chat titles in Tree, Machines, and Chats, including matches beyond the usual sidebar limits. Unread, Working, and Pinned show the whole branch around a match. Enable them together to see branches matching any selected status without duplicates. Clear search with Escape or the clear button.

Open the context menu on **New project** or the right-click or ellipsis menu on a project, then choose **New project group**. The form creates an empty group without assigning any projects. A normal click on **New project** still opens the project form.

Collapse all folds the current view and saves only what it changed. Restore previous state undoes those changes without undoing later actions in another view. If there is no saved state, Expand all opens all branches in the current view. Project and section menus also offer per-branch actions. A shared group can be folded independently on each machine.

## Browser state and navigation

Explicitly expanded branches are stored as chat IDs in `project-folders:expanded-chats`. Missing or malformed state starts with all branches folded; blocked storage keeps changes for the current page only.

Opening a nested chat unfolds only its displayed ancestor chain, once. A later manual fold remains until the user reopens the chat or expands the branch. Missing list entries during an update do not undo manual choices. Branches in other sections and behind archived parents are left alone.

Both tree construction and row projection are iterative. Rows are rendered as sibling wrappers with depth-based logical indentation, so chat depth does not consume the JavaScript call stack.

## Existing section behavior

Section auto-collapse remains independent of chat folding. Active or open chats keep automatically managed sections open, while a manual section fold wins. Activity ordering ranks sections by unread reply, then work, then conversation activity; projects keep their manually configured order.

Manual chat placement overrides the environment's section. Returning a chat to its working folder clears that placement. Hidden projects and sections follow the existing appearance settings.

## Validation

- [chat-tree.test.ts](../../chat-tree.test.ts): grouping, cycles, visibility, idle hiding and deep chains.
- [chat-tree-regression.test.ts](../../chat-tree-regression.test.ts): completed/error/waiting summaries, recent children and pinned branches.
- [nested-chats.test.tsx](../../nested-chats.test.tsx): real click handlers, fold persistence, navigation, row budgets, explicit expansion, attention labels, a 20,000-chat chain, menus and dragging.
- Existing thread-row, mobile, display, placement and localization tests cover shared behavior.

Live browser checks are required for CSS, hit targets, responsive layout and compatibility with the running BB shell; jsdom does not establish those results.
