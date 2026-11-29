import { create } from "zustand";
import type { AgentId } from "@/modules/settings/store";

export type ResumeRequest = {
  agent: AgentId;
  cwd: string | null;
  /** Harness session id, as read from the harness's own store. */
  sessionId: string;
};

type ResumeStore = {
  request: ResumeRequest | null;
  stage: (request: ResumeRequest) => void;
  /** Consume the request if it belongs to this thread. */
  take: (agent: string, cwd: string | null) => ResumeRequest | null;
};

export const useResumeRequestStore = create<ResumeStore>((set, get) => ({
  request: null,
  stage: (request) => set({ request }),
  take: (agent, cwd) => {
    const current = get().request;
    if (!current) return null;
    const normalize = (value: string | null) =>
      (value ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    if (current.agent !== agent || normalize(current.cwd) !== normalize(cwd)) {
      return null;
    }
    set({ request: null });
    return current;
  },
}));
