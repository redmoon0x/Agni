import { create } from "zustand";
import type { AgentId } from "@/modules/settings/store";
import type { WorkspaceEnv } from "@/modules/workspace";

export type ContinueIntent = {
  agent: AgentId;
  cwd: string | null;
  workspace: WorkspaceEnv;
  profileId: string;
  prompt: string;
  title: string;
};

type State = {
  pending: ContinueIntent | null;
  stage: (intent: ContinueIntent) => void;
  take: () => ContinueIntent | null;
};

/** "Continue on another account" travels from the capped thread to App. */
export const useContinueIntentStore = create<State>((set, get) => ({
  pending: null,
  stage: (intent) => set({ pending: intent }),
  take: () => {
    const pending = get().pending;
    if (pending) set({ pending: null });
    return pending;
  },
}));
