export {
  filterVisibleRecentThreads,
  partitionVisibleSections,
  RECENT_CHATS_GROUP_KEY,
  RECENT_CHATS_LIMIT,
  resolveSidebarViewMode,
  viewPatchForMode,
  type PartitionSectionsResult,
  type SectionFolderRef,
  type SidebarViewMode,
} from "./models/section-visibility";
export {
  buildProjectGroupNameMap,
  chatMatchesSearch,
  computeShownThreads,
  filterViewScopedThreads,
  folderChainMatches,
  threadTitleMatches,
} from "./models/sidebar-filters";
export {
  applyBulkCollapse,
  applyBulkRestoreOrExpand,
  BULK_SNAPSHOT_KEY,
  computeSidebarBulkState,
  computeSubtreeCollapseTargets,
  folderCollapseKey,
  parseBulkSnapshots,
  pruneSnapshotsAfterChatEdit,
  pruneSnapshotsAfterFolderEdit,
  serializeBulkSnapshots,
  type BulkCollapseSnapshot,
  type BulkFolderTarget,
  type BulkSnapshots,
} from "./models/bulk-collapse";
export {
  RecentChatsView,
  type RecentChatsViewProps,
} from "./ui/recent-chats";
export {
  SidebarViewSwitcher,
  type SidebarViewSwitcherProps,
} from "./ui/view-switcher";
export {
  SidebarBulkCollapseButton,
  SidebarEmptyFilter,
  SidebarSearchInput,
  SidebarStatusChips,
} from "./ui/sidebar-controls";
export { createdFolderParentKeys, movedFolderKeys } from "./models/folder-reveal";
export { useSidebarCollapse } from "./ui/use-sidebar-collapse";
export { usePinnedFilter } from "./ui/use-pinned-filter";
export {
  branchStatuses,
  COLLAPSED_STATUS_LABELS,
  COLLAPSED_STATUS_ORDER,
  MAX_COLLAPSED_STATUS_SLOTS,
  partitionCollapsedStatuses,
  type BranchStatusesOptions,
  type CollapsedBranchStatuses,
  type CollapsedStatusKind,
  type CollapsedStatusSummary,
  type CollapsedStatusTreeData,
  type PartitionedCollapsedStatuses,
} from "./models/collapsed-status";
export { CollapsedStatus } from "./ui/collapsed-status";
export {
  useCollapsedStatuses,
  type UseCollapsedStatusesParams,
  type UseCollapsedStatusesResult,
} from "./ui/use-collapsed-statuses";
