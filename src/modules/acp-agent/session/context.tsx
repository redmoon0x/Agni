import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
} from "react";
import { useStore } from "zustand";
import type { AcpStore } from "@/modules/acp-agent/projector";
import type { AcpClient } from "@/modules/acp-agent/session/client";
import {
  acpSessionKey,
  getOrCreateAcpSession,
  releaseAcpSession,
} from "@/modules/acp-agent/session/registry";
import {
  acquireProfile,
  releaseProfile,
} from "@/modules/agent-panel/lib/profileLock";
import { releaseAgentBridgeSession } from "@/modules/bridge/client";
import type { AcpSessionConfig } from "@/modules/acp-agent/types";

const AcpSessionContext = createContext<AcpClient | null>(null);
const AcpSessionKeyContext = createContext<string | null>(null);

export function AcpSessionProvider({
  config,
  children,
}: {
  config: AcpSessionConfig;
  children: ReactNode;
}) {
  const key = acpSessionKey(config);
  // Reuse the registry entry keyed by config identity rather than object identity.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by session key
  const client = useMemo(() => getOrCreateAcpSession(config), [key]);

  useEffect(() => {
    client.acquire();
    const profileId = config.profileId;
    if (profileId) acquireProfile(profileId);
    return () => {
      releaseAcpSession(key);
      if (profileId) releaseProfile(profileId);
      // The MCP grant outlives a panel remount but not the session itself; the
      // idle TTL in Rust is the backstop if this is never reached.
      void releaseAgentBridgeSession(key);
    };
  }, [client, config.profileId, key]);

  return (
    <AcpSessionContext.Provider value={client}>
      <AcpSessionKeyContext.Provider value={key}>
        {children}
      </AcpSessionKeyContext.Provider>
    </AcpSessionContext.Provider>
  );
}

export function useAcpClient(): AcpClient {
  const client = useContext(AcpSessionContext);
  if (!client) {
    throw new Error("useAcpClient must be used within AcpSessionProvider");
  }
  return client;
}

/** The registry key for this panel's session. */
export function useAcpSessionKey(): string {
  const key = useContext(AcpSessionKeyContext);
  if (!key) {
    throw new Error("useAcpSessionKey must be used within AcpSessionProvider");
  }
  return key;
}

/** Same call shape as the old global hook, scoped to this panel's session. */
export function useAcpStore<T>(selector: (state: AcpStore) => T): T {
  const client = useAcpClient();
  return useStore(client.store, selector);
}

/** The whole projection for this session (used when a component needs most of it). */
export function useAcpState(): AcpStore {
  const client = useAcpClient();
  return useStore(client.store, (state) => state);
}
