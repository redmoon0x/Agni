import { useCallback, useEffect, useRef, useState } from "react";
import {
  findLeafCwd,
  hasLeaf,
  leafIds,
  nextLeafId,
  type PaneNode,
  removeLeaf,
  type SplitDir,
  setLeafCwd as setLeafCwdInTree,
  siblingLeafOf,
  splitLeaf,
} from "@/modules/terminal/lib/panes";
import { disposeSession } from "@/modules/terminal/lib/useTerminalSession";
import { registerTerminalDock } from "@/modules/terminal-dock/lib/dockBridge";
import { publishDockLocation } from "@/modules/terminal-dock/lib/dockLocation";

// Matches the renderer slot pool size -- over this we'd evict an active leaf.
export const MAX_DOCK_PANES = 4;

/** The scope used when no project is open. */
const NO_PROJECT_SCOPE = "";

type DockState = { tree: PaneNode; activeLeafId: number };
type ScopedState = { scope: string; trees: Record<string, DockState> };

/**
 * Owns the bottom terminal panel's pane trees -- one per open project, with
 * the active project's tree mounted. Panes in a parked project keep their PTY
 * alive, so switching projects does not restart anything.
 */
export function useTerminalDock(
  initialCwd?: string,
  scopeKey?: string | null,
): TerminalDock {
  const scope = scopeKey ?? NO_PROJECT_SCOPE;
  const idRef = useRef(1);
  const [state, setState] = useState<ScopedState>(() => {
    const leafId = idRef.current++;
    return {
      scope,
      trees: {
        [scope]: {
          tree: { kind: "leaf", id: leafId, cwd: initialCwd },
          activeLeafId: leafId,
        },
      },
    };
  });

  // Deriving the next scope's tree during render keeps the mounted tree and the
  // project in the same frame; an effect would paint one frame of the old tree.
  if (state.scope !== scope) {
    setState((previous) => {
      if (previous.scope === scope) return previous;
      if (previous.trees[scope]) return { ...previous, scope };
      const leafId = idRef.current++;
      return {
        scope,
        trees: {
          ...previous.trees,
          [scope]: {
            tree: { kind: "leaf", id: leafId, cwd: initialCwd },
            activeLeafId: leafId,
          },
        },
      };
    });
  }

  const current = state.trees[scope] ?? state.trees[state.scope];
  const activeCwd = findLeafCwd(current.tree, current.activeLeafId) ?? null;
  const paneCount = leafIds(current.tree).length;

  const updateTree = useCallback(
    (transform: (dock: DockState) => DockState) => {
      setState((previous) => {
        const dock = previous.trees[previous.scope];
        if (!dock) return previous;
        const next = transform(dock);
        if (next === dock) return previous;
        return {
          ...previous,
          trees: { ...previous.trees, [previous.scope]: next },
        };
      });
    },
    [],
  );

  const splitActive = useCallback(
    (dir: SplitDir): number | null => {
      let newLeafId: number | null = null;
      updateTree((dock) => {
        if (leafIds(dock.tree).length >= MAX_DOCK_PANES) return dock;
        const splitId = idRef.current++;
        const leafId = idRef.current++;
        newLeafId = leafId;
        const cwd = findLeafCwd(dock.tree, dock.activeLeafId);
        const tree = splitLeaf(
          dock.tree,
          dock.activeLeafId,
          splitId,
          leafId,
          dir,
          cwd,
        );
        return { tree, activeLeafId: leafId };
      });
      return newLeafId;
    },
    [updateTree],
  );

  // Expose the live dock to non-React callers (ACP terminal auth).
  useEffect(() => {
    registerTerminalDock({
      splitActive,
      hasLeaf: (id) => hasLeaf(current.tree, id),
    });
    return () => registerTerminalDock(null);
  }, [splitActive, current.tree]);

  useEffect(() => {
    publishDockLocation(activeCwd, scope);
  }, [activeCwd, scope]);

  const focusPane = useCallback(
    (leafId: number) => {
      updateTree((dock) => {
        if (!hasLeaf(dock.tree, leafId) || dock.activeLeafId === leafId)
          return dock;
        return { ...dock, activeLeafId: leafId };
      });
    },
    [updateTree],
  );

  const focusNext = useCallback(
    (delta: 1 | -1) => {
      updateTree((dock) => {
        const next = nextLeafId(dock.tree, dock.activeLeafId, delta);
        if (next === dock.activeLeafId) return dock;
        return { ...dock, activeLeafId: next };
      });
    },
    [updateTree],
  );

  const setLeafCwd = useCallback(
    (leafId: number, cwd: string) => {
      updateTree((dock) => {
        const tree = setLeafCwdInTree(dock.tree, leafId, cwd);
        if (tree === dock.tree) return dock;
        return { ...dock, tree };
      });
    },
    [updateTree],
  );

  /** No-op on the last remaining pane -- collapse the dock instead of
   * leaving zero panes; a fresh pane is spawned the next time it opens. */
  const closePane = useCallback(
    (leafId: number) => {
      let removed = false;
      updateTree((dock) => {
        const tree = removeLeaf(dock.tree, leafId);
        if (tree === null) return dock;
        removed = true;
        const remaining = leafIds(tree);
        let activeLeafId = dock.activeLeafId;
        if (activeLeafId === leafId) {
          const sibling = siblingLeafOf(dock.tree, leafId);
          activeLeafId =
            sibling && remaining.includes(sibling) ? sibling : remaining[0];
        }
        return { tree, activeLeafId };
      });
      if (removed) disposeSession(leafId);
    },
    [updateTree],
  );

  const closeActive = useCallback(() => {
    const dock = state.trees[state.scope];
    if (!dock) return;
    closePane(dock.activeLeafId);
  }, [closePane, state]);

  /**
   * Tears down every live pane in every project and starts fresh at `cwd` --
   * used when the workspace environment changes, which invalidates all roots.
   */
  const resetDock = useCallback((cwd?: string) => {
    const leafId = idRef.current++;
    let toDispose: number[] = [];
    setState((previous) => {
      toDispose = Object.values(previous.trees).flatMap((dock) =>
        leafIds(dock.tree),
      );
      return {
        scope: previous.scope,
        trees: {
          [previous.scope]: {
            tree: { kind: "leaf", id: leafId, cwd },
            activeLeafId: leafId,
          },
        },
      };
    });
    for (const leafIdToClose of toDispose) disposeSession(leafIdToClose);
  }, []);

  return {
    tree: current.tree,
    activeLeafId: current.activeLeafId,
    activeCwd,
    paneCount,
    splitActive,
    focusPane,
    focusNext,
    setLeafCwd,
    closePane,
    closeActive,
    resetDock,
  };
}

export type TerminalDock = {
  tree: PaneNode;
  activeLeafId: number;
  activeCwd: string | null;
  paneCount: number;
  splitActive: (dir: SplitDir) => number | null;
  focusPane: (leafId: number) => void;
  focusNext: (delta: 1 | -1) => void;
  setLeafCwd: (leafId: number, cwd: string) => void;
  closePane: (leafId: number) => void;
  closeActive: () => void;
  resetDock: (cwd?: string) => void;
};
