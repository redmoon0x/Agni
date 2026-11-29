import { useEffect, useMemo, useRef } from "react";

/**
 * Resolves the explorer root. An explicit project root wins; otherwise the
 * terminal dock's active cwd is a convenience suggestion for a session that has
 * no project yet (falling back to the last dock cwd, then the workspace home).
 * Editor/preview/git tabs never drive this.
 */
export function useWorkspaceCwd(
  projectRoot: string | null,
  dockActiveCwd: string | null,
  fallback: string | null,
): { explorerRoot: string | null } {
  const lastDockCwd = useRef<string | null>(null);

  useEffect(() => {
    if (dockActiveCwd) lastDockCwd.current = dockActiveCwd;
  }, [dockActiveCwd]);

  const explorerRoot = useMemo<string | null>(() => {
    return projectRoot ?? dockActiveCwd ?? lastDockCwd.current ?? fallback;
  }, [projectRoot, dockActiveCwd, fallback]);

  return { explorerRoot };
}
