import { native } from "@/lib/native";
import { usePreferencesStore } from "@/modules/settings/preferences";
import { setActiveProjectId, setProjects } from "@/modules/settings/store";
import { currentWorkspaceEnv } from "@/modules/workspace";
import {
  createProject,
  nextActiveId,
  type ProjectEntry,
  projectId,
  projectsForWorkspace,
  resolveActiveProject,
  upsertProject,
} from "./lib/registry";

function state() {
  return usePreferencesStore.getState();
}

/**
 * Opens (or focuses) a project: authorizes its root in Rust, adds it to the
 * persisted list, and makes it active. Returns the normalized entry.
 */
export async function openProject(input: {
  root: string;
  workspace: import("@/modules/workspace").WorkspaceEnv;
  label?: string | null;
}): Promise<ProjectEntry> {
  const canonical = await native.workspaceAuthorizeRoot(
    input.root,
    input.workspace,
  );
  const entry = createProject({
    root: canonical || input.root,
    workspace: input.workspace,
    label: input.label ?? null,
  });
  const next = upsertProject(state().projects, entry);
  await setProjects(next);
  await setActiveProjectId(entry.id);
  return entry;
}

export async function setActiveProject(id: string): Promise<void> {
  const project = state().projects.find((entry) => entry.id === id);
  if (!project) return;
  await setActiveProjectId(id);
  await native
    .workspaceAuthorizeRoot(project.root, project.workspace)
    .catch(() => {});
}

/**
 * Removes a project and, when no other project shares its root, forgets it.
 * Closing the active project keeps the active slot inside the current
 * workspace so the explorer never points at a root the environment cannot
 * reach.
 */
export async function closeProject(id: string): Promise<void> {
  const current = state();
  const closing = current.projects.find((entry) => entry.id === id);
  const next = current.projects.filter((entry) => entry.id !== id);
  await setProjects(next);
  if (current.activeProjectId === id) {
    const inScope = projectsForWorkspace(next, currentWorkspaceEnv());
    await setActiveProjectId(
      (resolveActiveProject(inScope, nextActiveId(inScope, id)) ?? null)?.id ??
        null,
    );
  }
  if (
    closing &&
    !next.some(
      (entry) =>
        projectId(entry.root, entry.workspace) ===
        projectId(closing.root, closing.workspace),
    )
  ) {
    await native
      .workspaceForget(closing.root, closing.workspace)
      .catch(() => {});
  }
}
