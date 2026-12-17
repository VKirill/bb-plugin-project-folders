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
  ProjectGroupHeading,
  type ProjectGroupHeadingProps,
} from "./ui/project-group-heading";
export { SidebarNewProjectButton } from "./ui/sidebar-new-project-button";
export {
  AssignProjectGroupDialog,
  ProjectGroupAppearanceDialog,
  ProjectGroupFormDialog,
  type ProjectGroupFormTarget,
} from "./ui/project-group-dialogs";
