import { Badge } from "@/components/ui/badge";
import { useEffect, useState } from "react";
import { native } from "@/lib/native";
import { acpAgent, isAcpAgentId } from "@/modules/acp-agent/lib/agent";
import { lastCommands } from "@/modules/acp-agent/lib/commandCatalog";
import {
  type OmpMcpConfig,
  ompMcpServers,
} from "@/modules/acp-agent/lib/ompMcp";
import { usePreferencesStore } from "@/modules/settings/preferences";
import { SectionHeader } from "../components/SectionHeader";

/**
 * Read-only inventory: command names, MCP server names and skill directory
 * names. No activation, no secret values and no absolute paths.
 */
export function CapabilityInventory() {
  const installed = usePreferencesStore((state) => state.installedAcpAgents);
  const bridgeOn = usePreferencesStore((state) => state.agentBridgeTools);
  const [skills, setSkills] = useState<Record<string, string[]>>({});
  const [ompServers, setOmpServers] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cwd = await native.workspaceCurrentDir().catch(() => null);
      const inventory = await native.acpSkillInventory(cwd).catch(() => []);
      if (cancelled) return;
      setSkills(
        Object.fromEntries(inventory.map((entry) => [entry.agent, entry.names])),
      );
      if (!installed.some((agent) => agent.id === "omp") || !cwd) return;
      try {
        const config = await native.acpOmpMcpConfig(cwd);
        if (!cancelled) {
          setOmpServers(
            ompMcpServers(config as OmpMcpConfig).map((server) => server.name),
          );
        }
      } catch {
        // A malformed user config is a session problem; the inventory omits it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [installed]);

  const mcpNames = [
    ...(bridgeOn ? ["agni"] : []),
    ...ompServers,
  ];

  return (
    <div className="flex flex-col gap-3">
      <SectionHeader
        title="Capabilities"
        description="Last known commands, MCP servers and skill directories. Read-only."
      />
      {installed.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/70 px-4 py-6 text-center text-[12px] text-muted-foreground">
          No ACP agents installed yet.
        </div>
      ) : (
        installed.map((agent) => {
          const label = isAcpAgentId(agent.id)
            ? acpAgent(agent.id).label
            : agent.label;
          const commands = lastCommands(agent.id).map(
            (command) => `/${command.name}`,
          );
          const skillNames = skills[agent.id] ?? [];
          return (
            <div
              key={agent.id}
              className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5"
            >
              <div className="mb-2 flex items-baseline gap-2">
                <span className="text-[12px] font-medium">{label}</span>
                <span className="text-[10.5px] text-muted-foreground">
                  {agent.id} {agent.version}
                </span>
              </div>
              <InventoryRow label="Commands" items={commands} />
              <InventoryRow label="MCP" items={mcpNames} />
              <InventoryRow label="Skills" items={skillNames} />
            </div>
          );
        })
      )}
    </div>
  );
}

function InventoryRow({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="flex min-w-0 items-start gap-2 py-0.5">
      <span className="w-20 shrink-0 text-[10.5px] text-muted-foreground">
        {label}
      </span>
      {items.length === 0 ? (
        <span className="text-[11px] text-muted-foreground/60">None reported</span>
      ) : (
        <div className="flex min-w-0 flex-wrap gap-1">
          {items.map((item) => (
            <Badge
              key={item}
              variant="secondary"
              className="max-w-full truncate text-[10px] font-normal"
            >
              {item}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
