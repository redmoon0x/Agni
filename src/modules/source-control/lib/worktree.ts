const WORKTREE_SEGMENT = /-worktrees\/([^/]+)\/?$/;

/**
 * The branch slug encoded in a `<repo>-worktrees/<slug>` path, or null when the
 * cwd is a normal checkout. Used to label a thread as Local vs Worktree without
 * a round-trip to git.
 */
export function worktreeBranch(cwd: string | null): string | null {
  if (!cwd) return null;
  const normalized = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  const match = normalized.match(WORKTREE_SEGMENT);
  return match?.[1] ? match[1] : null;
}

export function isWorktreeCwd(cwd: string | null): boolean {
  return worktreeBranch(cwd) !== null;
}

/** The main checkout path encoded in a `<repo>-worktrees/<slug>` cwd. */
export function worktreeRepoRoot(cwd: string | null): string | null {
  if (!cwd) return null;
  const normalized = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!WORKTREE_SEGMENT.test(normalized)) return null;
  return normalized.replace(/-worktrees\/[^/]+\/?$/, "");
}
