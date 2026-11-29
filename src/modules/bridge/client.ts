import {
  agentBridgeGrantSession,
  agentBridgeReleaseSession,
  agentBridgeSetMode,
  agentBridgeStart,
  agentBridgeStop,
  agentToolReply,
} from "@/lib/native";
import type { AcpMcpServer } from "@/modules/acp-agent/lib/ompMcp";
import type { AgniRuntimeMode } from "@/modules/acp-agent/lib/runtimeModes";
import { usePreferencesStore } from "@/modules/settings/preferences";

/** Tokens this window minted, so a mode change or a shutdown can reach them. */
const mintedTokens = new Set<string>();

/** The token a given session key received, so a mode change can find it. */
const tokenBySessionKey = new Map<string, string>();

/**
 * The bridge entry for `session/new`. Each session gets its own token, minted in
 * Rust and bound to that session's root and permission mode, so two threads on
 * different projects cannot read each other's workspace and a supervised session
 * gets a smaller tool surface than an auto one.
 *
 * Returns null when the feature is off, which keeps stock behavior byte-for-byte.
 */
export async function agentBridgeServer(
  cwd: string,
  mode: AgniRuntimeMode,
  sessionKey: string,
  depth = 0,
): Promise<AcpMcpServer | null> {
  if (!usePreferencesStore.getState().agentBridgeTools) return null;
  try {
    const info = await agentBridgeStart();
    const token = await agentBridgeGrantSession(cwd, mode, depth, sessionKey);
    mintedTokens.add(token);
    tokenBySessionKey.set(sessionKey, token);
    return {
      name: "agni",
      type: "http",
      url: info.url,
      headers: [{ name: "Authorization", value: `Bearer ${token}` }],
    };
  } catch {
    // A bridge that cannot start must not block a session.
    return null;
  }
}

/**
 * Push a permission-mode change into the live grant. A harness keeps the header
 * it was given, so this is the only way a mode switch takes effect mid-session.
 */
export async function syncAgentBridgeMode(
  sessionKey: string,
  mode: AgniRuntimeMode,
): Promise<void> {
  const token = tokenBySessionKey.get(sessionKey);
  if (!token) return;
  await agentBridgeSetMode(token, mode).catch(() => {});
}

/** Drop a session's grant when its panel closes for good. */
export async function releaseAgentBridgeSession(
  sessionKey: string,
): Promise<void> {
  const token = tokenBySessionKey.get(sessionKey);
  if (!token) return;
  tokenBySessionKey.delete(sessionKey);
  mintedTokens.delete(token);
  await agentBridgeReleaseSession(token).catch(() => {});
}

export function resetAgentBridgeTokensForTests(): void {
  mintedTokens.clear();
  tokenBySessionKey.clear();
}

/**
 * Answer a host tool call. Always replies, even for names this build cannot
 * serve, so a session can never block on the Rust-side timeout.
 */
export async function replyToAgentTool(
  requestId: string,
  handler: () => Promise<unknown> | unknown,
): Promise<void> {
  try {
    const result = await handler();
    await agentToolReply({ requestId, ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await agentToolReply({ requestId, ok: false, error: message }).catch(
      () => {},
    );
  }
}

/**
 * Turning the preference off must retire the listener and every grant, not just
 * stop advertising it. Returns the unsubscribe.
 */
export function watchAgentBridge(): () => void {
  let enabled = usePreferencesStore.getState().agentBridgeTools;
  return usePreferencesStore.subscribe((state) => {
    if (state.agentBridgeTools === enabled) return;
    enabled = state.agentBridgeTools;
    if (enabled) return;
    for (const token of mintedTokens) {
      void agentBridgeReleaseSession(token).catch(() => {});
    }
    mintedTokens.clear();
    tokenBySessionKey.clear();
    void agentBridgeStop().catch(() => {});
  });
}
