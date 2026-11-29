import type { WorkspaceEnv } from "@/modules/workspace";

export type ProjectEntry = {
  /** Stable id derived from the normalized root + workspace scope. */
  id: string;
  root: string;
  workspace: WorkspaceEnv;
  label: string;
};

function normalizeRoot(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export function workspaceScope(workspace: WorkspaceEnv): string {
  return workspace.kind === "wsl" ? `wsl:${workspace.distro}` : "local";
}

export function projectId(root: string, workspace: WorkspaceEnv): string {
  return `${workspaceScope(workspace)}::${normalizeRoot(root)}`;
}

export function projectLabel(root: string): string {
  const normalized = root.replace(/\\/g, "/").replace(/\/+$/, "");
  const idx = normalized.lastIndexOf("/");
  const base = idx >= 0 ? normalized.slice(idx + 1) : normalized;
  return base || normalized || root;
}

export function createProject(input: {
  root: string;
  workspace: WorkspaceEnv;
  label?: string | null;
  id?: string | null;
}): ProjectEntry {
  const root = input.root.replace(/\\/g, "/");
  return {
    id: input.id ?? projectId(root, input.workspace),
    root,
    workspace: input.workspace,
    label:
      input.label?.trim() || projectLabel(root),
  };
}

/** Adds or replaces a project keyed by id, preserving list order. */
export function upsertProject(
  projects: readonly ProjectEntry[],
  next: ProjectEntry,
): ProjectEntry[] {
  const idx = projects.findIndex((entry) => entry.id === next.id);
  if (idx < 0) return [...projects, next];
  const copy = [...projects];
  copy[idx] = next;
  return copy;
}

export function removeProject(
  projects: readonly ProjectEntry[],
  id: string,
): ProjectEntry[] {
  return projects.filter((entry) => entry.id !== id);
}

/** Longest-prefix match of a cwd against the open projects' roots. */
export function findProjectForCwd(
  projects: readonly ProjectEntry[],
  cwd: string | null,
): ProjectEntry | null {
  if (!cwd) return null;
  const target = normalizeRoot(cwd);
  let best: ProjectEntry | null = null;
  let bestLen = -1;
  for (const project of projects) {
    const root = normalizeRoot(project.root);
    if (!root) continue;
    if (target === root || target.startsWith(`${root}/`)) {
      if (root.length > bestLen) {
        best = project;
        bestLen = root.length;
      }
    }
  }
  return best;
}

export function resolveActiveProject(
  projects: readonly ProjectEntry[],
  activeId: string | null,
): ProjectEntry | null {
  if (activeId) {
    const found = projects.find((entry) => entry.id === activeId);
    if (found) return found;
  }
  return projects[0] ?? null;
}
/** Projects that belong to one workspace scope, preserving registry order. */
export function projectsForWorkspace(
  projects: readonly ProjectEntry[],
  workspace: WorkspaceEnv,
): ProjectEntry[] {
  const scope = workspaceScope(workspace);
  return projects.filter((entry) => workspaceScope(entry.workspace) === scope);
}

/** Next active id after closing `id`: the neighbour, else null. */
export function nextActiveId(
  projects: readonly ProjectEntry[],
  id: string,
): string | null {
  const idx = projects.findIndex((entry) => entry.id === id);
  if (idx < 0) return projects[0]?.id ?? null;
  const remaining = projects.filter((entry) => entry.id !== id);
  if (remaining.length === 0) return null;
  return remaining[Math.min(idx, remaining.length - 1)]?.id ?? null;
}

function parseWorkspace(value: unknown): WorkspaceEnv | null {
  if (!value || typeof value !== "object") return null;
  const kind = (value as { kind?: unknown }).kind;
  if (kind === "local") return { kind: "local" };
  if (kind === "wsl") {
    const distro = (value as { distro?: unknown }).distro;
    if (typeof distro === "string" && distro) return { kind: "wsl", distro };
  }
  return null;
}

/** Robust parse of persisted projects; drops malformed entries, dedupes. */
export function parseProjects(value: unknown): ProjectEntry[] {
  if (!Array.isArray(value)) return [];
  const out: ProjectEntry[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const root = (raw as { root?: unknown }).root;
    const workspace = parseWorkspace((raw as { workspace?: unknown }).workspace);
    if (typeof root !== "string" || !root.trim() || !workspace) continue;
    const label = (raw as { label?: unknown }).label;
    const project = createProject({
      root,
      workspace,
      label: typeof label === "string" ? label : null,
    });
    if (seen.has(project.id)) continue;
    seen.add(project.id);
    out.push(project);
  }
  return out;
}

/** Seeds the registry from the single-folder `lastProjectRoot` preference. */
export function migrateLegacyProject(
  projects: readonly ProjectEntry[],
  lastProjectRoot: string | null,
): ProjectEntry[] {
  if (!lastProjectRoot?.trim()) return [...projects];
  const legacy = createProject({
    root: lastProjectRoot,
    workspace: { kind: "local" },
  });
  if (projects.some((entry) => entry.id === legacy.id)) return [...projects];
  return [...projects, legacy];
}
