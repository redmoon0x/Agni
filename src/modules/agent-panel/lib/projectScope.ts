import { isPathWithinRoots } from "@/modules/acp-agent/lifecycle";
import { worktreeRepoRoot } from "@/modules/source-control/lib/worktree";

/**
 * Whether a thread's cwd works inside `root`: directly, or through a worktree of
 * that checkout (`<repo>-worktrees/<branch>`), which belongs to the same project.
 */
export function cwdInProject(cwd: string | null, root: string | null): boolean {
  if (!cwd || !root) return false;
  if (isPathWithinRoots(cwd, [root])) return true;
  const repo = worktreeRepoRoot(cwd);
  return repo !== null && isPathWithinRoots(repo, [root]);
}

/**
 * The newest agent thread working in `root`. A project without a thread answers
 * null, so the panel shows the start surface instead of a thread whose agent
 * would run in another folder.
 */
export function threadIdForRoot(
  tabs: readonly { id: number; cwd: string | null }[],
  root: string | null,
): number | null {
  if (!root) return null;
  for (let index = tabs.length - 1; index >= 0; index -= 1) {
    const tab = tabs[index];
    if (tab && cwdInProject(tab.cwd, root)) return tab.id;
  }
  return null;
}
