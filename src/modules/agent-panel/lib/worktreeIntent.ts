import { create } from "zustand";

type State = {
  /** Tab id whose checkout dialog should open, or null. */
  tabId: number | null;
  request: (tabId: number) => void;
  take: (tabId: number) => boolean;
};

/** `/worktree` is a composer command, but the dialog lives on the thread row. */
export const useWorktreeIntent = create<State>((set, get) => ({
  tabId: null,
  request: (tabId) => set({ tabId }),
  take: (tabId) => {
    if (get().tabId !== tabId) return false;
    set({ tabId: null });
    return true;
  },
}));
