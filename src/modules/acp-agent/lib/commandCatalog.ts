import type { AcpCommand } from "@/modules/acp-agent/types";

/**
 * Last successful slash-command catalog per harness. A failed start resets the
 * live session state, and an empty menu would hide commands the user just used.
 * The settings view runs in a separate webview, so the catalog is also written
 * to localStorage.
 */
const byAgent = new Map<string, AcpCommand[]>();
const KEY_PREFIX = "agni.acpCommands.";

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function fromStorage(agent: string): AcpCommand[] {
  try {
    const raw = storage()?.getItem(`${KEY_PREFIX}${agent}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry): AcpCommand[] => {
      if (!entry || typeof entry !== "object") return [];
      const record = entry as Record<string, unknown>;
      if (typeof record.name !== "string" || !record.name) return [];
      return [
        {
          name: record.name,
          ...(typeof record.description === "string"
            ? { description: record.description }
            : {}),
          ...(typeof record.inputHint === "string"
            ? { inputHint: record.inputHint }
            : {}),
          source: record.source === "agni" ? "agni" : "agent",
        },
      ];
    });
  } catch {
    return [];
  }
}

export function rememberCommands(agent: string, commands: AcpCommand[]): void {
  if (commands.length === 0) return;
  byAgent.set(agent, commands);
  try {
    storage()?.setItem(`${KEY_PREFIX}${agent}`, JSON.stringify(commands));
  } catch {
    // Quota or privacy mode; the in-memory copy still serves this window.
  }
}

export function lastCommands(agent: string): AcpCommand[] {
  const remembered = byAgent.get(agent);
  if (remembered) return remembered;
  const stored = fromStorage(agent);
  if (stored.length > 0) byAgent.set(agent, stored);
  return stored;
}
