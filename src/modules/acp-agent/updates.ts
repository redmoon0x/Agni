import { invoke } from "@tauri-apps/api/core";

export type AgentUpdate = {
  id: string;
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  status: "update" | "current" | "manual" | "error";
  message: string | null;
  url: string | null;
};

/** Read-only: compare installed CLIs with their fixed public release feeds. */
export async function checkAgentUpdates(
  agents: readonly { id: string; version: string }[],
): Promise<AgentUpdate[]> {
  return invoke<AgentUpdate[]>("agent_updates_check", {
    agents: agents.map((agent) => ({
      id: agent.id,
      version: agent.version,
    })),
  });
}
