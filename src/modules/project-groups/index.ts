export {
  projectGroupSchema,
  projectGroupsRpc,
  type ProjectGroup,
} from "./contract";
export {
  isProjectGroupHidden,
  isProjectHiddenByGroup,
  partitionProjectsByGroup,
  resolveProjectGroupStyle,
  type PartitionedProjects,
  type ProjectGroupBucket,
  type ProjectGroupLook,
} from "./models/grouping";
export {
  ancestors,
  collectNestedRoots,
  groupOptions,
  inheritedStyles,
  nestedGroups,
  nextProjectGroupHidden,
  resolveProjectGroupHidden,
  type NestedProjectGroup,
  type NestedRoots,
  type ProjectGroupHiddenState,
} from "./models/hierarchy";
