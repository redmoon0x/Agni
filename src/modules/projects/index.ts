export {
  createProject,
  findProjectForCwd,
  migrateLegacyProject,
  nextActiveId,
  parseProjects,
  projectId,
  projectLabel,
  projectsForWorkspace,
  resolveActiveProject,
  upsertProject,
  type ProjectEntry,
} from "./lib/registry";

export type OpenProjectInput = {
  root: string;
  workspace: import("@/modules/workspace").WorkspaceEnv;
  label?: string | null;
};
