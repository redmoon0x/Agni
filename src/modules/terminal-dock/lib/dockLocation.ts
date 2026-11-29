import { create } from "zustand";

/**
 * Where the terminal dock is right now. Published by `useTerminalDock` so a
 * surface outside the dock (the project switcher) can offer to promote the
 * dock's folder without a provider chain.
 */
type DockLocation = { cwd: string | null; scope: string | null };

export const useDockLocation = create<DockLocation>(() => ({
  cwd: null,
  scope: null,
}));

export function publishDockLocation(
  cwd: string | null,
  scope: string | null,
): void {
  const current = useDockLocation.getState();
  if (current.cwd === cwd && current.scope === scope) return;
  useDockLocation.setState({ cwd, scope });
}
