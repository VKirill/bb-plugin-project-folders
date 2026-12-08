import { expect, it } from "vitest";
import {
  sidebarTreeLayout,
  TREE_ROW_PADDING,
  TREE_CONTENT_PADDING,
  TREE_CHEVRON_WIDTH,
  TREE_LABEL_GAP,
  TREE_BRANCH_TOGGLE_WIDTH,
  TREE_THREAD_GAP,
  TREE_DEFAULT_INDENT,
} from "./tree-layout";

it("keeps guides under parent chevrons and chats one complete level deeper at every depth", () => {
  for (const indent of [0, 4, 8, 16, 32]) {
    const layout = sidebarTreeLayout(indent);
    for (let depth = 0; depth <= 5; depth++) {
      const parent = depth * layout.childStep;
      const chevron = parent + TREE_ROW_PADDING + TREE_CONTENT_PADDING;
      const parentIcon = chevron + TREE_CHEVRON_WIDTH + TREE_LABEL_GAP;
      const childContent = parent + layout.childStep;
      const chatRow = childContent + layout.chatOffset;
      const chatMarker = chatRow + TREE_ROW_PADDING + TREE_CONTENT_PADDING;
      const childFolderIcon =
        childContent +
        TREE_ROW_PADDING +
        TREE_CONTENT_PADDING +
        TREE_CHEVRON_WIDTH +
        TREE_LABEL_GAP;
      const showAllIcon = chatRow + TREE_ROW_PADDING + TREE_CONTENT_PADDING;
      expect(parent + layout.guideOffset).toBe(
        chevron + TREE_CHEVRON_WIDTH / 2,
      );
      expect(chatMarker).toBe(parentIcon + layout.childStep);
      expect(chatMarker).toBe(childFolderIcon);
      expect(showAllIcon).toBe(chatMarker);
      expect(chatRow).toBeGreaterThan(parentIcon);
    }
  }
});

it("retains the chevron column even at zero indent and bounds invalid settings", () => {
  expect(sidebarTreeLayout(0)).toEqual({
    guideOffset: 10,
    childPadding: 0,
    chatOffset: 17,
    childStep: 11,
  });
  expect(sidebarTreeLayout(4).childStep).toBe(15);
  expect(sidebarTreeLayout(8).childPadding).toBe(8);
  expect(sidebarTreeLayout(-10).childPadding).toBe(0);
  expect(sidebarTreeLayout(100).childPadding).toBe(32);
  expect(sidebarTreeLayout(NaN).childPadding).toBe(TREE_DEFAULT_INDENT);
});

it("steps 12 px per level by default", () => {
  expect(sidebarTreeLayout(TREE_DEFAULT_INDENT).childStep).toBe(12);
});

it("puts a nested chat's arrow and icon in the columns of a section's chevron and icon", () => {
  const { chatOffset } = sidebarTreeLayout(TREE_DEFAULT_INDENT);
  // The arrow starts after the content padding, like a section's chevron.
  const sectionChevron = TREE_ROW_PADDING + TREE_CONTENT_PADDING;
  const chatArrow = TREE_ROW_PADDING + TREE_CONTENT_PADDING;
  expect(chatArrow).toBe(sectionChevron);
  // Arrow column + row gap is where a flat list starts its chats, so a chat's
  // icon sits over a sibling folder's icon with or without a branch.
  const nestedChatMarker =
    TREE_ROW_PADDING +
    TREE_BRANCH_TOGGLE_WIDTH +
    TREE_THREAD_GAP +
    TREE_CONTENT_PADDING;
  const flatChatMarker = chatOffset + TREE_ROW_PADDING + TREE_CONTENT_PADDING;
  const folderIcon =
    TREE_ROW_PADDING + TREE_CONTENT_PADDING + TREE_CHEVRON_WIDTH + TREE_LABEL_GAP;
  expect(nestedChatMarker).toBe(flatChatMarker);
  expect(nestedChatMarker).toBe(folderIcon);
  // The arrow itself still fits in its column.
  expect(TREE_CONTENT_PADDING + TREE_CHEVRON_WIDTH).toBeLessThanOrEqual(
    TREE_BRANCH_TOGGLE_WIDTH,
  );
});
