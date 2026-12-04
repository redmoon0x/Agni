import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "@/lib/utils";
import type { AgentId, AgentPanelMode } from "@/modules/settings/store";
import type { AgentTab } from "@/modules/tabs/lib/useTabs";
import type { WorkspaceEnv } from "@/modules/workspace";
import { AgentIcon } from "./AgentIcon";
import { AgentPanel } from "./AgentPanel";
import { AgentStartSurface } from "./AgentStartSurface";
import { useAgentTabStatus } from "./lib/agentTabStatus";
import { threadTitle } from "./lib/threads";
import { useThreadUiStore } from "./lib/threadUiStore";

type Props = {
  tabs: AgentTab[];
  activeId: number | null;
  /** Stable keys of the threads shown beside the active one. */
  tiledKeys?: readonly string[];
  onToggleTile?: (key: string) => void;
  /** The panel is expanded; a collapsed panel must still notify. */
  visible: boolean;
  workspace: WorkspaceEnv;
  /** Workspace root for a session that has not started yet. */
  cwd: string | null;
  /** Tabs restored from the last launch; their harness session resumes once. */
  resumeTabIds?: ReadonlySet<number>;
  /** Full-workspace surface (focus) or the compact right dock. */
  layoutMode: AgentPanelMode;
  onToggleLayout: () => void;
  onOpenFile: (path: string, line?: number) => void;
  onOpenDiff: (path: string) => void;
  onSwitchProfile: (tab: AgentTab, profileId: string) => void;
  onFanout: (spec: {
    agent: AgentId;
    cwd: string | null;
    workspace: WorkspaceEnv;
    models: { model: string; prompt: string }[];
  }) => void;
  onOpenAgent: (
    agent: AgentId,
    profileId?: string | null,
    modelId?: string | null,
  ) => void;
  onActivateTab: (id: number) => void;
  /** Start another harness in a fresh thread with a handoff prompt. */
  onSpawnAgent?: (
    agent: AgentId,
    profileId: string | null,
    modelId: string | null,
    prompt: string,
  ) => void;
  /** `/btw`: open a side thread seeded with the main thread's tail. */
  onAskAside?: (tab: AgentTab, question: string, context: string) => void;
  runAvailable?: boolean;
  onRunProject?: () => void;
};

/** The bar over a tile: the thread's live title, and the way back to one pane. */
function TileBar({
  tab,
  active,
  onActivate,
  onClose,
}: {
  tab: AgentTab;
  active: boolean;
  onActivate: () => void;
  onClose: () => void;
}) {
  const liveTitle = useAgentTabStatus(
    (state) => state.tabs[tab.id]?.title ?? null,
  );
  const customTitle = useThreadUiStore(
    (state) => state.titles[tab.key] ?? null,
  );
  const title =
    customTitle ??
    threadTitle({
      liveTitle,
      initialPrompt: tab.initialPrompt ?? null,
      fallback: tab.cwd?.split(/[\\/]/).filter(Boolean).pop() ?? tab.title,
    });
  return (
    <div
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 border-b border-border/60 px-2",
        active ? "bg-background/70" : "bg-background/40",
      )}
    >
      <AgentIcon agent={tab.agent} size={11} className="shrink-0" />
      <button
        type="button"
        onClick={onActivate}
        className={cn(
          "min-w-0 flex-1 truncate text-left text-[11.5px]",
          active ? "font-medium text-foreground" : "text-muted-foreground",
        )}
      >
        {title}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={`Close ${title} view`}
        title="Close view"
        className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground/60 transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
      >
        <HugeiconsIcon icon={Cancel01Icon} size={10} strokeWidth={2} />
      </button>
    </div>
  );
}

/**
 * Hosts every open agent conversation. Choosing a harness lives in the panel
 * itself (header and composer pickers), so the dock has no list of its own.
 * Threads marked Open beside share the surface; every pane stays live.
 */
export function AgentDock({
  tabs,
  activeId,
  tiledKeys,
  onToggleTile,
  visible,
  workspace,
  cwd,
  resumeTabIds,
  layoutMode,
  onToggleLayout,
  onOpenFile,
  onOpenDiff,
  onSwitchProfile,
  onFanout,
  onOpenAgent,
  onActivateTab,
  onSpawnAgent,
  onAskAside,
  runAvailable,
  onRunProject,
}: Props) {
  const startSurface = (
    <AgentStartSurface
      workspace={workspace}
      cwd={cwd}
      tabs={tabs}
      onOpenAgent={onOpenAgent}
      onActivateTab={onActivateTab}
    />
  );

  if (tabs.length === 0) return startSurface;

  const shown = new Set<number>();
  if (activeId !== null) shown.add(activeId);
  for (const tab of tabs) {
    if (tiledKeys?.includes(tab.key)) shown.add(tab.id);
  }
  const tiled = activeId !== null && shown.size > 1;

  return (
    <div
      className={
        tiled
          ? "flex h-full min-h-0 gap-2 overflow-x-auto p-2"
          : "relative h-full min-h-0 bg-card"
      }
    >
      {activeId === null ? (
        <div className="absolute inset-0 z-10">{startSurface}</div>
      ) : null}
      {tabs.map((tab) => {
        const visibleTab = tiled ? shown.has(tab.id) : activeId === tab.id;
        return (
          <div
            key={tab.id}
            className={cn(
              tiled
                ? "relative flex min-h-0 min-w-[360px] flex-1 flex-col overflow-hidden rounded-xl border border-border/60 bg-card"
                : "absolute inset-0 flex flex-col",
              !visibleTab &&
                (tiled ? "hidden" : "invisible pointer-events-none"),
              tiled && tab.id === activeId && "ring-1 ring-primary/40",
            )}
            aria-hidden={!visibleTab}
            onPointerDownCapture={
              tiled && tab.id !== activeId
                ? () => onActivateTab(tab.id)
                : undefined
            }
          >
            {tiled && onToggleTile ? (
              <TileBar
                tab={tab}
                active={tab.id === activeId}
                onActivate={() => onActivateTab(tab.id)}
                onClose={() => onToggleTile(tab.key)}
              />
            ) : null}
            <div className="min-h-0 flex-1">
              <AgentPanel
                agent={tab.agent}
                cwd={tab.cwd}
                workspace={tab.workspace}
                onOpenFile={onOpenFile}
                onOpenDiff={onOpenDiff}
                tabId={tab.id}
                tabActive={visible && activeId === tab.id}
                profileId={tab.profileId}
                onSwitchProfile={(profileId) => onSwitchProfile(tab, profileId)}
                initialModel={tab.initialModel}
                initialPrompt={tab.initialPrompt}
                resumeLatest={resumeTabIds?.has(tab.id) ?? false}
                layoutMode={layoutMode}
                onToggleLayout={onToggleLayout}
                tabs={tabs}
                onOpenAgent={onOpenAgent}
                onActivateTab={onActivateTab}
                onSpawnAgent={onSpawnAgent}
                variant={tab.variant ?? null}
                spawnDepth={tab.spawnDepth ?? 0}
                onAskAside={
                  onAskAside
                    ? (question, context) => onAskAside(tab, question, context)
                    : undefined
                }
                onFanout={(models) =>
                  onFanout({
                    agent: tab.agent,
                    cwd: tab.cwd,
                    workspace: tab.workspace,
                    models,
                  })
                }
                runAvailable={runAvailable}
                onRunProject={onRunProject}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
