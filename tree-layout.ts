/** Shared geometry for folder headings, guides, chat rows and Show all. */
export const TREE_ROW_PADDING = 3;
export const TREE_CONTENT_PADDING = 1;
export const TREE_CHEVRON_WIDTH = 12;
export const TREE_LABEL_GAP = 5;
export const TREE_MARKER_WIDTH = 18;
/** Gap between a chat row's branch column and its link (`.pf-thread`). */
export const TREE_THREAD_GAP = 2;
/**
 * Branch toggle column of a chat in a nested list. Its chevron starts after
 * the content padding, exactly where a section's chevron starts, and the column
 * plus the row gap is as wide as the chevron and label gap of a section. So a
 * chat's arrow, its guide line and its icon share the columns of the sections
 * around it, at every depth.
 */
export const TREE_BRANCH_TOGGLE_WIDTH =
  TREE_CHEVRON_WIDTH + TREE_LABEL_GAP - TREE_THREAD_GAP;
/** Indent setting by default: a 12 px step per level on a desktop. */
export const TREE_DEFAULT_INDENT = 1;

export function sidebarTreeLayout(indent: number) {
  const padding = Number.isFinite(indent)
    ? Math.min(32, Math.max(0, indent))
    : TREE_DEFAULT_INDENT;
  const guideOffset =
    TREE_ROW_PADDING + TREE_CONTENT_PADDING + TREE_CHEVRON_WIDTH / 2;
  // Chats have no expand/collapse control. Reserve its column so their marker
  // occupies the same column as a child folder's marker, never its chevron.
  const chatOffset = TREE_CHEVRON_WIDTH + TREE_LABEL_GAP;
  return {
    guideOffset,
    childPadding: padding,
    chatOffset,
    childStep: guideOffset + 1 + padding,
  };
}
