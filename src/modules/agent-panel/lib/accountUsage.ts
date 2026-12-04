import { invoke } from "@tauri-apps/api/core";
import { type AgentProfile, profileEnvWire } from "./profile";

export type AccountUsageWindow = {
  label: string;
  usedPercent: number;
  resetsAt: string | null;
};

export type AccountUsage = {
  status:
    | "ready"
    | "signedOut"
    | "expired"
    | "unavailable"
    | "rateLimited"
    | "error";
  message: string | null;
  plan: string | null;
  windows: AccountUsageWindow[];
  checkedAt: number;
};

/**
 * Claude Code subscription windows for one account. Reads Claude's own saved
 * login in Rust; the token never reaches this side.
 */
export async function fetchClaudeUsage(
  profile: AgentProfile | null,
): Promise<AccountUsage> {
  return invoke<AccountUsage>("claude_usage", {
    env: profile ? profileEnvWire(profile) : [],
  });
}

/** 0 to 100, the highest window the account has used. */
export function usagePercent(value: AccountUsage | undefined): number | null {
  const windows = value?.windows;
  if (value?.status !== "ready" || !windows || windows.length === 0) {
    return null;
  }
  return Math.max(...windows.map((window) => window.usedPercent));
}
