import {
  Add01Icon,
  ArrowDown01Icon,
  Clock01Icon,
  Copy01Icon,
  FileEditIcon,
  Loading03Icon,
  MaximizeScreenIcon,
  MoreHorizontalIcon,
  PanelRightIcon,
  PowerIcon,
  RefreshIcon,
  Robot01Icon,
  Search01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  type ClipboardEvent,
  Fragment,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { native } from "@/lib/native";
import { cn } from "@/lib/utils";
import {
  acpModeState,
  groupConfigValuesByProvider,
  groupModelsByProvider,
} from "@/modules/acp-agent/acpState";
import { ClaudeLogoIcon } from "@/modules/acp-agent/ClaudeLogoIcon";
import { CommandCodeLogoIcon } from "@/modules/acp-agent/CommandCodeLogoIcon";
import {
  type AcpElicitationValues,
  defaultElicitationValues,
  elicitationContent,
} from "@/modules/acp-agent/elicitation";
import { HermesLogoIcon } from "@/modules/acp-agent/HermesLogoIcon";
import { KiloLogoIcon } from "@/modules/acp-agent/KiloLogoIcon";
import {
  type AcpAgentFlavor,
  acpAgent,
  isAcpAgentId,
} from "@/modules/acp-agent/lib/agent";
import {
  lastCommands,
  rememberCommands,
} from "@/modules/acp-agent/lib/commandCatalog";
import { useWorktreeIntent } from "@/modules/agent-panel/lib/worktreeIntent";
import {
  isOneTimeAllow,
  isRejectKind,
  permissionScope,
} from "@/modules/acp-agent/lib/permission";
import {
  AGNI_RUNTIME_MODES,
  DEFAULT_RUNTIME_MODE,
  resolveCompatibleRuntimeMode,
  runtimeModeForCurrent,
} from "@/modules/acp-agent/lib/runtimeModes";
import { acpTurnFiles, type TurnFile } from "@/modules/acp-agent/lib/turnFiles";
import { OmpLogoIcon } from "@/modules/acp-agent/OmpLogoIcon";
import { OpenCodeLogoIcon } from "@/modules/acp-agent/OpenCodeLogoIcon";
import type { AcpClient } from "@/modules/acp-agent/session/client";
import {
  AcpSessionProvider,
  useAcpClient,
  useAcpSessionKey,
  useAcpState,
  useAcpStore,
} from "@/modules/acp-agent/session/context";
import type {
  AcpAttachment,
  AcpConfigOption,
  AcpDiffChange,
  AcpElicitationRequest,
  AcpMessage,
  AcpModeState,
  AcpPermissionSubject,
  AcpSessionConfig,
  AcpSessionInfo,
  AcpToolCall,
  AcpToolContent,
  AcpUsage,
} from "@/modules/acp-agent/types";
import { AgentPicker } from "@/modules/agent-panel/AgentPicker";
import {
  forgetAgentTab,
  reportAgentTabStatus,
  reportAgentTabTitle,
  tabStatusFromRun,
} from "@/modules/agent-panel/lib/agentTabStatus";
import { clipboardImageFiles } from "@/modules/agent-panel/lib/clipboardImages";
import { formatElapsedMs } from "@/modules/agent-panel/lib/elapsed";
import { agentSessionConfig } from "@/modules/agent-panel/lib/launch";
import {
  type CatalogModel,
  modelCatalogKey,
} from "@/modules/agent-panel/lib/modelCatalog";
import { useAgentPickerIntent } from "@/modules/agent-panel/lib/pickerIntent";
import { useResumeRequestStore } from "@/modules/agent-panel/lib/resumeIntent";
import {
  formatCost,
  formatCount,
  formatTokens,
} from "@/modules/agent-panel/lib/usage";
import { AgentCard, AgentError } from "@/modules/agent-ui/Card";
import { AgentChangedFilesCard } from "@/modules/agent-ui/ChangedFilesCard";
import {
  AgentAttachmentChip,
  AgentAttachmentRow,
  AgentComposerChip,
  AgentComposerFrame,
  AgentComposerIconButton,
  AgentComposerSendButton,
  AgentComposerTextarea,
  AgentSuggestionItem,
  AgentSuggestions,
} from "@/modules/agent-ui/Composer";
import { AgentConversation } from "@/modules/agent-ui/Conversation";
import { AgentEmptyState } from "@/modules/agent-ui/EmptyState";
import { AgentFindBar } from "@/modules/agent-ui/FindBar";
import {
  AgentHeader,
  AgentIconButton,
  type AgentRunStatus,
  type AgentSubtitleTone,
} from "@/modules/agent-ui/Header";
import { mainThreadContext, parseBtwCommand } from "@/modules/agent-ui/lib/btw";
import {
  clearDraft,
  readDraft,
  writeDraft,
} from "@/modules/agent-ui/lib/draft";
import { findMatches, stepMatch } from "@/modules/agent-ui/lib/find";
import {
  type AttachedBlock,
  folderBlockText,
  folderContextBlock,
  splitAttachedContext,
} from "@/modules/agent-ui/lib/folderContext";
import {
  type GroupedItem,
  groupToolRuns,
  normalizeToolStatus,
} from "@/modules/agent-ui/lib/groupToolRuns";
import { minimapMarkers } from "@/modules/agent-ui/lib/minimap";
import {
  baseName,
  displayPath,
  resolveToolPath,
} from "@/modules/agent-ui/lib/path";
import {
  recallPrompt,
  recordPrompt,
} from "@/modules/agent-ui/lib/promptHistory";
import { playCompletionSound } from "@/modules/agent-ui/lib/sounds";
import {
  detectSlashToken,
  hasSlashCommand,
  replaceSlashToken,
  type SlashToken,
} from "@/modules/agent-ui/lib/tokens";
import {
  groupTurns,
  turnRunningStep,
  turnStatus,
  turnSummary,
} from "@/modules/agent-ui/lib/turns";
import {
  AgentAssistantMessage,
  AgentUserMessage,
} from "@/modules/agent-ui/Messages";
import { AgentQueuedRuns } from "@/modules/agent-ui/QueuedRunsControl";
import { AgentThinking } from "@/modules/agent-ui/Thinking";
import { AgentTimelineMinimap } from "@/modules/agent-ui/TimelineMinimap";
import { AgentToolGroup } from "@/modules/agent-ui/ToolGroup";
import { AgentToolRow, type AgentToolStatus } from "@/modules/agent-ui/ToolRow";
import { AgentTurnCard } from "@/modules/agent-ui/TurnCard";
import type { PromptQueueApi } from "@/modules/agent-ui/usePromptQueue";
import { usePromptQueue } from "@/modules/agent-ui/usePromptQueue";
import { syncAgentBridgeMode } from "@/modules/bridge/client";
import {
  type CommandPaletteFileHit,
  useWorkspaceFileSearch,
} from "@/modules/command-palette/useWorkspaceFileSearch";
import {
  holdFromLimit,
  isHeld,
  isLimitError,
} from "@/modules/agent-panel/lib/accountLimit";
import { useContinueIntentStore } from "@/modules/agent-panel/lib/continueIntent";
import {
  isHarnessFailure,
  nextModelHealth,
} from "@/modules/agent-panel/lib/modelHealth";
import { mimeForPath } from "@/modules/media-preview/lib/mime";
import { usePreviewAnnotateDraftStore } from "@/modules/preview-annotate";
import {
  manualSendCount,
  markRepaired,
  noteManualSend,
  repairPrompt,
  runTurnCheck,
  shouldRepair,
} from "@/modules/run/lib/turnCheck";
import { usePreferencesStore } from "@/modules/settings/preferences";
import {
  type AgentId,
  type AgentPanelMode,
  setAccountHold,
  setAcpAdditionalDirectories,
  setModelHealth,
  setAcpRuntimeMode,
  setAgentModel,
  setAgentModelCatalog,
} from "@/modules/settings/store";
import { useGlobalShortcuts } from "@/modules/shortcuts";
import type { AgentTab } from "@/modules/tabs/lib/useTabs";
import { type WorkspaceEnv, workspaceScopeKey } from "@/modules/workspace";

type Props = {
  agent: string;
  cwd: string | null;
  workspace: WorkspaceEnv;
  onOpenFile?: (path: string, line?: number) => void;
  onOpenDiff?: (path: string) => void;
  /** The project declares a run contract; offer it beside changed files. */
  runAvailable?: boolean;
  onRunProject?: () => void;
  initialModel?: string | null;
  initialPrompt?: string | null;
  onFanout?: (models: { model: string; prompt: string }[]) => void;
  tabId?: number;
  active?: boolean;
  profileId?: string | null;
  onSwitchProfile?: (profileId: string) => void;
  /** Open sessions, so the picker can focus them instead of duplicating. */
  tabs: readonly AgentTab[];
  onOpenAgent: (
    agent: AgentId,
    profileId: string | null,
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
  /** Restored tab: resume its latest harness session once connected. */
  resumeLatest?: boolean;
  /** Full-workspace surface (focus) or the compact right dock. */
  layoutMode: AgentPanelMode;
  onToggleLayout: () => void;
  /** Sibling-thread discriminator (`btw`, `spawn:<n>`). */
  variant?: string | null;
  /** Spawn depth, for agent-requested threads. */
  spawnDepth?: number;
  /** `/btw`: open a side thread with this question and the main thread tail. */
  onAskAside?: (question: string, context: string) => void;
};

type AtToken = { query: string; start: number };
type MentionEntry = { rel: string; path: string };

/**
 * Pastes larger than this become a workspace file rather than composer text.
 * 32 KiB is roughly a screen of dense code: past a certain size the textarea
 * stops being a message and starts being a document.
 */
const LARGE_PASTE_CHARS = 32 * 1024;

const MAX_ATTACHMENTS = 4;
const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024;
/** Two folder trees is already ~480 lines of orientation; more crowds the prompt. */
const MAX_FOLDER_CONTEXTS = 2;
const MAX_DROPPED_FILE_BYTES = 64 * 1024;
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const AUDIO_EXT = new Set(["mp3", "wav", "m4a", "ogg", "webm", "flac"]);

function runAcpAction(client: AcpClient, action: Promise<unknown>) {
  void action.catch((error) => {
    client.setLocal({ rpcError: String(error) });
  });
}

function formatProviderLabel(providerId: string, providerName: string): string {
  const raw = providerName || providerId;
  if (!raw) return "";
  // Keep explicit human-readable names like "OpenRouter" or "Recommended".
  if (/[A-Z]/.test(raw) || raw.includes(" ")) return raw;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function stripProviderPrefix(
  name: string,
  providerId: string,
  groupName: string,
): string {
  const candidates = [groupName, providerId].filter(Boolean);
  let result = name.trim();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const prefix = `${candidate}/`;
    if (result.toLowerCase().startsWith(prefix.toLowerCase())) {
      result = result.slice(prefix.length);
      return result.trim();
    }
    const dash = `${candidate} - `;
    if (result.toLowerCase().startsWith(dash.toLowerCase())) {
      result = result.slice(dash.length);
      return result.trim();
    }
    const colon = `${candidate}:`;
    if (result.toLowerCase().startsWith(colon.toLowerCase())) {
      result = result.slice(colon.length);
      return result.trim();
    }
  }
  return result;
}

function staticAgentLabel(agent: string): string {
  if (agent === "custom") return "Custom ACP";
  return isAcpAgentId(agent) ? acpAgent(agent).label : agent;
}

function AgentMark({
  agent,
  size,
  className,
}: {
  agent: string;
  size: number;
  className?: string;
}) {
  if (agent === "opencode") {
    return <OpenCodeLogoIcon size={size} className={className} />;
  }
  if (agent === "kilo") {
    return <KiloLogoIcon size={size} className={className} />;
  }
  if (agent === "commandcode") {
    return <CommandCodeLogoIcon size={size} className={className} />;
  }
  if (agent === "claude") {
    return <ClaudeLogoIcon size={size} className={className} />;
  }
  if (agent === "hermes") {
    return <HermesLogoIcon size={size} className={className} />;
  }
  if (agent === "omp") {
    return <OmpLogoIcon size={size} className={className} />;
  }
  return <HugeiconsIcon icon={Robot01Icon} size={size} className={className} />;
}

function readAttachment(
  file: File,
  kind: "image" | "audio",
): Promise<AcpAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(reader.error ?? new Error("Could not read file"));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const data = result.slice(result.indexOf(",") + 1);
      if (!data) {
        reject(new Error("Could not encode file"));
        return;
      }
      resolve({
        type: kind,
        name: file.name,
        data,
        mimeType: file.type || (kind === "image" ? "image/png" : "audio/mpeg"),
      });
    };
    reader.readAsDataURL(file);
  });
}

function detectAtToken(value: string, caret: number): AtToken | null {
  const uptoCaret = value.slice(0, caret);
  const at = uptoCaret.lastIndexOf("@");
  if (at === -1) return null;
  const before = uptoCaret[at - 1];
  if (before !== undefined && !/\s/.test(before)) return null;
  const query = uptoCaret.slice(at + 1);
  if (/\s/.test(query)) return null;
  return { query, start: at };
}

function contentKey(content: AcpToolContent): string {
  if (content.type === "diff")
    return `diff:${content.path}:${content.changes.length}:${content.patch?.length ?? 0}`;
  if (content.type === "terminal") return `terminal:${content.terminalId}`;
  if (content.type === "content")
    return `content:${content.content.text ?? ""}`;
  return `unknown:${JSON.stringify(content.value)}`;
}

function DiffChangeList({ changes }: { changes: AcpDiffChange[] }) {
  if (changes.length === 0) return null;
  return (
    <ul className="space-y-0.5 px-2.5 pt-1.5 font-mono text-[11px]">
      {changes.map((change) => (
        <li
          key={`${change.operation}:${change.oldPath ?? ""}:${change.path}`}
          className="flex items-baseline gap-1.5"
        >
          <span
            className={cn(
              "shrink-0 uppercase",
              change.operation === "delete" && "text-destructive",
              change.operation === "add" && "text-[var(--terminal-ansi-green)]",
              (change.operation === "modify" ||
                change.operation === "move" ||
                change.operation === "copy") &&
                "text-primary",
              change.operation !== "delete" &&
                change.operation !== "add" &&
                change.operation !== "modify" &&
                change.operation !== "move" &&
                change.operation !== "copy" &&
                "text-muted-foreground",
            )}
          >
            {change.operation}
          </span>
          <span className="min-w-0 flex-1 break-all text-muted-foreground">
            {change.oldPath
              ? `${change.oldPath} -> ${change.path}`
              : change.path}
          </span>
          {change.fileType && change.fileType !== "text" ? (
            <span className="shrink-0 text-muted-foreground/70">
              {change.fileType}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function ToolContentItem({
  content,
  cwd,
  onOpenPath,
}: {
  content: AcpToolContent;
  cwd?: string | null;
  onOpenPath?: (path: string) => void;
}) {
  if (content.type === "diff") {
    // v2 reports `changes` plus an optional git patch; there is no
    // old/new text pair, so the patch (or the change list) carries the render.
    const binary =
      content.changes.length > 0 &&
      content.changes.every(
        (change) => change.fileType && change.fileType !== "text",
      );
    return (
      <div className="border-t border-border/40">
        <div className="px-2.5 pt-1.5 font-mono text-[11px] text-muted-foreground">
          {onOpenPath ? (
            <button
              type="button"
              onClick={() =>
                onOpenPath(resolveToolPath(content.path, cwd ?? null))
              }
              title={content.path}
              className="max-w-full truncate text-left hover:text-foreground hover:underline"
            >
              {displayPath(content.path, cwd ?? null)}
            </button>
          ) : (
            <span className="block truncate" title={content.path}>
              {displayPath(content.path, cwd ?? null)}
            </span>
          )}
        </div>
        <DiffChangeList changes={content.changes} />
        {binary ? (
          <p className="px-2.5 pt-1.5 text-[11px] text-muted-foreground">
            Binary change, no text preview.
          </p>
        ) : null}
        {content.oldText !== null ? (
          <pre className="select-text max-h-32 overflow-auto border-b border-destructive/10 bg-destructive/[0.025] px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-destructive/80">
            {content.oldText}
          </pre>
        ) : null}
        {content.patch ? (
          <pre className="select-text max-h-48 overflow-auto border-t border-border/40 px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
            {content.patch}
          </pre>
        ) : content.oldText === null && !binary ? (
          <pre className="select-text max-h-48 overflow-auto px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
            {content.newText || "File deleted"}
          </pre>
        ) : null}
      </div>
    );
  }
  if (content.type === "content") {
    return <ContentBlockView content={content.content} compact />;
  }
  if (content.type === "terminal") {
    return <TerminalOutput terminalId={content.terminalId} />;
  }
  return null;
}

function TerminalOutput({ terminalId }: { terminalId: string }) {
  const client = useAcpClient();
  const terminal = useAcpStore((state) => state.terminals[terminalId]);
  const polling =
    terminal === undefined ||
    (terminal.source !== "agent" && terminal.state !== "exited");
  useEffect(() => {
    if (!polling) return;
    void client.refreshTerminal(terminalId);
    const timer = window.setInterval(() => {
      void client.refreshTerminal(terminalId);
    }, 900);
    return () => window.clearInterval(timer);
  }, [client, polling, terminalId]);
  if (!terminal) {
    return (
      <div className="border-t border-border/40 px-2.5 py-2 font-mono text-[11px] text-muted-foreground">
        terminal {terminalId}
      </div>
    );
  }
  return (
    <div className="border-t border-border/40">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2.5 pt-1.5 font-mono text-[11px] text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {terminal.title ?? terminal.command ?? terminalId}
        </span>
        {terminal.cwd ? (
          <span
            className="min-w-0 truncate text-muted-foreground/70"
            title={terminal.cwd}
          >
            {terminal.cwd}
          </span>
        ) : null}
        {terminal.state ? <span>{terminal.state}</span> : null}
        {terminal.exitCode !== null ? (
          <span>exit {terminal.exitCode}</span>
        ) : null}
        {terminal.signal ? <span>{terminal.signal}</span> : null}
        {terminal.output ? (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(terminal.output ?? "");
            }}
            title="Copy output"
            aria-label="Copy terminal output"
            className="shrink-0 rounded p-0.5 text-muted-foreground/60 transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
          >
            <HugeiconsIcon icon={Copy01Icon} size={10} strokeWidth={1.8} />
          </button>
        ) : null}
      </div>
      {terminal.output ? (
        <pre className="select-text max-h-48 overflow-auto px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {terminal.output}
        </pre>
      ) : null}
    </div>
  );
}

function ContentBlockView({
  content,
  compact = false,
}: {
  content: AcpMessage["content"][number];
  compact?: boolean;
}) {
  const resource = content.resource;
  if (content.type === "text") {
    if (!content.text || !compact) return null;
    return (
      <pre className="select-text max-h-48 overflow-auto border-t border-border/40 px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
        {content.text}
      </pre>
    );
  }
  if (content.type === "image" && content.data && content.mimeType) {
    return (
      <img
        src={`data:${content.mimeType};base64,${content.data}`}
        alt={content.name ?? "Agent supplied image"}
        className="mt-2 max-h-72 max-w-full rounded-md border border-border/50 object-contain"
      />
    );
  }
  if (content.type === "audio" && content.data && content.mimeType) {
    return (
      // biome-ignore lint/a11y/useMediaCaption: agent audio data URIs cannot carry a caption track
      <audio controls className="mt-2 max-w-full">
        <source
          src={`data:${content.mimeType};base64,${content.data}`}
          type={content.mimeType}
        />
      </audio>
    );
  }
  if (content.type === "resource" && resource) {
    const text = typeof resource.text === "string" ? resource.text : null;
    const uri = typeof resource.uri === "string" ? resource.uri : "Resource";
    return text ? (
      <details className="mt-2 rounded-md border border-border/50 px-2.5 py-1.5 text-[11px]">
        <summary className="cursor-pointer text-muted-foreground">
          {uri}
        </summary>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap">
          {text}
        </pre>
      </details>
    ) : (
      <span className="mt-2 block text-[11px] text-muted-foreground">
        {uri}
      </span>
    );
  }
  if (content.type === "resource_link" && content.uri) {
    return (
      <span
        className="mt-2 block truncate text-[11px] text-muted-foreground"
        title={content.uri}
      >
        {content.name ?? content.uri}
      </span>
    );
  }
  return null;
}

const ACP_TOOL_STATUS: Record<AcpToolCall["status"], AgentToolStatus> = {
  pending: "pending",
  in_progress: "running",
  completed: "success",
  failed: "error",
  cancelled: "cancelled",
};

function ToolRow({
  tool,
  cwd,
  onOpenPath,
}: {
  tool: AcpToolCall;
  cwd: string | null;
  onOpenPath?: (path: string, line?: number) => void;
}) {
  const location = tool.locations[0];
  // ACP reports locations relative to the agent's cwd; file IO needs absolute.
  const resolvedPath = location ? resolveToolPath(location.path, cwd) : null;
  return (
    <AgentToolRow
      title={tool.title || tool.name || tool.kind}
      subtitle={location ? displayPath(location.path, cwd) : null}
      kind={tool.kind}
      status={ACP_TOOL_STATUS[tool.status] ?? "pending"}
      meta={tool.name}
      path={resolvedPath}
      line={location?.line}
      onOpenPath={onOpenPath}
      detail={
        tool.content.length > 0 ? (
          <div>
            {tool.content.map((content) => (
              <ToolContentItem
                key={contentKey(content)}
                content={content}
                cwd={cwd}
                onOpenPath={onOpenPath ? (path) => onOpenPath(path) : undefined}
              />
            ))}
          </div>
        ) : null
      }
    />
  );
}

function Message({
  message,
  streaming,
  canEdit,
  onEdit,
}: {
  message: AcpMessage;
  streaming?: boolean;
  /** Only the trailing prompt can be re-sent: ACP cannot truncate a session. */
  canEdit?: boolean;
  onEdit?: (text: string, blocks: AttachedBlock[]) => void;
}) {
  const client = useAcpClient();
  const sessionId = useAcpStore((state) => state.sessionId);
  const canFork = useAcpStore((state) => state.capabilities.sessionFork);
  const extras = message.content
    .filter((content) => content.type !== "text")
    .map((content, index) => (
      <ContentBlockView key={`${content.type}-${index}`} content={content} />
    ));

  if (message.role === "thought") {
    return (
      <AgentThinking text={message.text}>
        {extras.length > 0 ? (
          <div className="mt-2 space-y-1">{extras}</div>
        ) : null}
      </AgentThinking>
    );
  }
  if (message.role === "user") {
    const split = splitAttachedContext(message.text);
    return (
      <AgentUserMessage
        text={split.text}
        attached={split.blocks}
        actions={
          <>
            <MessageAction
              label="Copy"
              onClick={() => {
                void navigator.clipboard?.writeText(split.text);
              }}
            />
            {canEdit ? (
              <MessageAction
                label="Edit"
                title="Edit and resend this prompt"
                onClick={() => onEdit?.(split.text, split.blocks)}
              />
            ) : null}
          </>
        }
      >
        {extras.length > 0 ? (
          <div className="mt-2 space-y-1">{extras}</div>
        ) : null}
      </AgentUserMessage>
    );
  }
  return (
    <AgentAssistantMessage
      text={message.text}
      streaming={streaming}
      actions={
        canFork && sessionId ? (
          <button
            type="button"
            onClick={() => runAcpAction(client, client.forkSession(sessionId))}
            title="Fork this session from here"
            className="rounded-md border border-border/50 bg-popover/95 px-2 py-1 text-[10.5px] text-muted-foreground shadow-sm backdrop-blur transition-colors hover:text-foreground"
          >
            Fork
          </button>
        ) : undefined
      }
    >
      {extras}
    </AgentAssistantMessage>
  );
}

function MessageAction({
  label,
  title,
  onClick,
}: {
  label: string;
  title?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      className="rounded-md border border-border/50 bg-popover/95 px-2 py-1 text-[10.5px] text-muted-foreground shadow-sm backdrop-blur transition-colors hover:text-foreground"
    >
      {label}
    </button>
  );
}

function itemKey(item: GroupedItem<AcpToolCall, AcpMessage>): string {
  if (item.kind === "message") return item.message.id;
  if (item.kind === "tool") return item.tool.id;
  return item.id;
}

/** One row inside a turn: narration, a single tool, or a narrated tool run. */
function TimelineRow({
  item,
  cwd,
  onOpenPath,
}: {
  item: GroupedItem<AcpToolCall, AcpMessage>;
  cwd: string | null;
  onOpenPath?: (path: string) => void;
}) {
  // `data-thread-item` lets find-in-thread scroll to the owning row without a
  // ref registry that would have to be rebuilt on every stream frame.
  if (item.kind === "message") {
    return (
      <div data-thread-item={item.message.id}>
        <Message message={item.message} />
      </div>
    );
  }
  if (item.kind === "tool") {
    return (
      <div data-thread-item={item.tool.id}>
        <ToolRow tool={item.tool} cwd={cwd} onOpenPath={onOpenPath} />
      </div>
    );
  }
  return (
    <div data-thread-item={item.id}>
      <AgentToolGroup
        label={item.label}
        status={item.status}
        count={item.tools.length}
      >
        {item.tools.map((tool) => (
          <ToolRow
            key={tool.id}
            tool={tool}
            cwd={cwd}
            onOpenPath={onOpenPath}
          />
        ))}
      </AgentToolGroup>
    </div>
  );
}

function PlanList() {
  const plan = useAcpStore((state) => state.plan);
  const planId = useAcpStore((state) => state.planId);
  const [open, setOpen] = useState(true);
  if (plan.length === 0) return null;
  const done = plan.filter((entry) => entry.status === "completed").length;
  return (
    <div className="mx-2 mb-2 rounded-lg border border-border/60 bg-foreground/[0.02]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left"
        aria-expanded={open}
      >
        <span className="text-[11.5px] font-semibold">Plan</span>
        {planId ? (
          <span
            className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground/70"
            title={planId}
          >
            {planId}
          </span>
        ) : (
          <span className="flex-1" />
        )}
        <span className="text-[11px] text-muted-foreground">
          {done}/{plan.length}
        </span>
        <span className="flex-1" />
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          size={12}
          className={cn(
            "text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      <div className="mx-2.5 h-0.5 overflow-hidden rounded-full bg-foreground/[0.05]">
        <div
          className="h-full rounded-full bg-primary/70 transition-[width]"
          style={{ width: `${Math.round((done / plan.length) * 100)}%` }}
        />
      </div>
      {open ? (
        <div className="space-y-1 px-2.5 pb-2">
          {plan.map((entry) => (
            <div key={entry.content} className="flex items-start gap-2">
              <span
                className={cn(
                  "mt-1 size-1.5 shrink-0 rounded-full",
                  entry.status === "completed" && "bg-muted-foreground/40",
                  entry.status === "in_progress" && "animate-pulse bg-primary",
                  (!entry.status || entry.status === "pending") &&
                    "border border-muted-foreground/40",
                )}
              />
              <span
                className={cn(
                  "text-[12px] leading-relaxed",
                  entry.status === "completed" &&
                    "text-muted-foreground line-through",
                )}
              >
                {entry.content}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function PermissionSubjectDetail({
  subject,
}: {
  subject: AcpPermissionSubject;
}) {
  if (subject.type === "tool_call") {
    const tool = subject.toolCall;
    if (!tool.title && !tool.name) return null;
    return (
      <div className="mt-1 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground/80">
          {tool.title || tool.name}
        </span>
        {tool.name && tool.title ? (
          <span className="ml-1.5 font-mono text-muted-foreground/70">
            {tool.name}
          </span>
        ) : null}
      </div>
    );
  }
  if (subject.type === "command") {
    return (
      <div className="mt-1.5 rounded-md border border-border/60 bg-background/60 px-2 py-1.5">
        <div className="truncate font-mono text-[11px]">{subject.command}</div>
        <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
          {subject.cwd}
        </div>
      </div>
    );
  }
  return (
    <div className="mt-1.5 rounded-md border border-border/60 bg-background/60 px-2 py-1.5 font-mono text-[11px] text-muted-foreground break-all">
      {JSON.stringify(subject.value)}
    </div>
  );
}

/**
 * Pending approvals as one slim bar above the composer: one line per request,
 * `Approve all` when several are waiting, and only the first one expanded.
 *
 * A bar rather than a modal because a turn can ask several times while the user
 * is reading, and a stack of cards pushes the conversation around. The queued
 * requests are real JSON-RPC ids, so the count is shown to make it obvious
 * nothing was dropped.
 */
function ApprovalBar() {
  const client = useAcpClient();
  const permission = useAcpStore((state) => state.permission);
  const queued = useAcpStore((state) => state.pendingPermissions);

  if (!permission) return null;
  const requests = [permission, ...queued];

  // "Approve all" is only offered when every request presents the *same
  // one-time* approve option. Two reasons:
  // - same id, so the shortcut cannot accept something a per-request choice would
  //   have phrased differently;
  // - one-time only, so pressing one button never creates a standing grant the
  //   user did not ask for. A lasting grant outlives the turn and, on a
  //   worker-style agent, would outlive the task.
  const approveOptions = requests.map((request) =>
    request.options.find((option) => isOneTimeAllow(option.kind)),
  );
  const canApproveAll =
    requests.length > 1 &&
    approveOptions.every(
      (option) =>
        option !== undefined && option.optionId === approveOptions[0]?.optionId,
    );

  const label = (request: (typeof requests)[number]) =>
    request.title ??
    (request.subject?.type === "command"
      ? request.subject.command
      : request.subject?.type === "tool_call"
        ? (request.subject.toolCall.title ?? request.subject.toolCall.name)
        : null) ??
    "Run a tool";

  return (
    <div className="mx-4 mb-2 rounded-xl border border-primary/25 bg-primary/[0.04]">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="text-[11.5px] font-semibold text-primary">
          {requests.length === 1
            ? "Approval needed"
            : `${requests.length} approvals needed`}
        </span>
        <span className="flex-1" />
        {canApproveAll ? (
          <button
            type="button"
            onClick={() => {
              const optionId = approveOptions[0]?.optionId;
              if (!optionId) return;
              // Answer the visible one; each reply promotes the next.
              client.respondPermission(optionId);
            }}
            className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:bg-primary/20"
          >
            Approve all
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => client.respondPermission("cancelled")}
          className="rounded-md border border-border px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:bg-foreground/[0.06]"
        >
          Deny
        </button>
      </div>
      {queued.length > 0 ? (
        <div className="border-t border-primary/15 px-3 py-1.5 text-[11px] text-muted-foreground">
          {queued.length} more waiting
        </div>
      ) : null}
      <div className="space-y-1 px-3 pb-2.5">
        <div className="truncate text-[12.5px] font-medium">
          {label(permission)}
        </div>
        {permission.description ? (
          <p className="text-[11.5px] leading-snug text-muted-foreground">
            {permission.description}
          </p>
        ) : null}
        {permission.subject ? (
          <PermissionSubjectDetail subject={permission.subject} />
        ) : null}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {permission.options.map((option) => {
            const scope = permissionScope(option.kind);
            const reject = isRejectKind(option.kind);
            return (
              <button
                key={option.optionId}
                type="button"
                onClick={() => client.respondPermission(option.optionId)}
                title={
                  scope === "lasting"
                    ? "Grants until the session ends, not just this action"
                    : undefined
                }
                className={cn(
                  "rounded-md border px-2.5 py-1 text-[11.5px] transition-colors",
                  reject
                    ? "border-border text-muted-foreground hover:bg-foreground/[0.05]"
                    : scope === "lasting"
                      ? "border-amber-500/40 bg-amber-500/10 text-foreground hover:bg-amber-500/20"
                      : "border-primary/40 bg-primary/10 text-foreground hover:bg-primary/20",
                )}
              >
                {option.name}
                {scope === "lasting" ? (
                  <span className="ml-1 text-[11px] uppercase tracking-wide text-amber-500/90">
                    lasting
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ElicitationForm({
  elicitation,
}: {
  elicitation: Extract<AcpElicitationRequest, { mode: "form" }>;
}) {
  const client = useAcpClient();
  const [values, setValues] = useState<AcpElicitationValues>(() =>
    defaultElicitationValues(elicitation.fields),
  );
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const content = elicitationContent(elicitation.fields, values);
    if (!content) {
      setInvalid(true);
      return;
    }
    client.respondElicitation("accept", content);
  };

  return (
    <AgentCard
      eyebrow="Input required"
      title={elicitation.title ?? "The agent needs information"}
      description={elicitation.message}
      tone="primary"
    >
      <div className="space-y-2.5">
        {elicitation.fields.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10.5px] tracking-wide text-muted-foreground/60 uppercase">
              {elicitation.fields.length} questions
            </span>
            {elicitation.fields.map((field, index) => (
              <span
                key={field.name}
                className="rounded-sm bg-foreground/[0.06] px-1.5 py-0.5 text-[9.5px] text-muted-foreground"
              >
                {index + 1}. {field.title || field.name}
              </span>
            ))}
          </div>
        ) : null}
        {elicitation.fields.map((field, index) => {
          const id = `elicitation-${String(elicitation.id)}-${field.name}`;
          const value = values[field.name];
          return (
            <div
              key={field.name}
              className="space-y-1"
              aria-label={`Question ${index + 1} of ${elicitation.fields.length}`}
            >
              {field.type === "boolean" ? (
                <label
                  htmlFor={id}
                  className="flex cursor-pointer items-center gap-2 text-[11px]"
                >
                  <input
                    id={id}
                    type="checkbox"
                    checked={value === true}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [field.name]: event.target.checked,
                      }))
                    }
                  />
                  {field.title}
                </label>
              ) : (
                <>
                  <label htmlFor={id} className="block text-[11px] font-medium">
                    {field.title}
                    {field.required ? " *" : ""}
                  </label>
                  {field.type === "select" ? (
                    <select
                      id={id}
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [field.name]: event.target.value,
                        }))
                      }
                      className="h-8 w-full rounded-md border border-border/70 bg-background px-2 text-[11px] outline-none focus:border-primary/70"
                    >
                      <option value="">Select an option</option>
                      {field.choices.map((choice) => (
                        <option key={choice.id} value={choice.id}>
                          {choice.name}
                        </option>
                      ))}
                    </select>
                  ) : field.type === "multiselect" ? (
                    <div className="space-y-1 rounded-md border border-border/70 bg-background px-2 py-1.5">
                      {field.choices.map((choice) => {
                        const selected = Array.isArray(value)
                          ? value.includes(choice.id)
                          : false;
                        const optionId = `${id}-${choice.id}`;
                        return (
                          <label
                            key={choice.id}
                            htmlFor={optionId}
                            className="flex cursor-pointer items-center gap-2 text-[11px]"
                          >
                            <input
                              id={optionId}
                              type="checkbox"
                              checked={selected}
                              onChange={(event) =>
                                setValues((current) => {
                                  const existing = current[field.name];
                                  const ids = Array.isArray(existing)
                                    ? existing
                                    : [];
                                  return {
                                    ...current,
                                    [field.name]: event.target.checked
                                      ? [...ids, choice.id]
                                      : ids.filter(
                                          (item) => item !== choice.id,
                                        ),
                                  };
                                })
                              }
                            />
                            {choice.name}
                          </label>
                        );
                      })}
                    </div>
                  ) : field.type === "json" ? (
                    <textarea
                      id={id}
                      rows={4}
                      spellCheck={false}
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [field.name]: event.target.value,
                        }))
                      }
                      placeholder={'{ "key": "value" }'}
                      className="w-full resize-y rounded-md border border-border/70 bg-background px-2 py-1.5 font-mono text-[11px] outline-none focus:border-primary/70"
                    />
                  ) : (
                    <input
                      id={id}
                      type={
                        field.secret
                          ? "password"
                          : field.type === "string"
                            ? "text"
                            : "number"
                      }
                      autoComplete={field.secret ? "off" : undefined}
                      step={field.type === "integer" ? "1" : "any"}
                      value={typeof value === "string" ? value : ""}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          [field.name]: event.target.value,
                        }))
                      }
                      className="h-8 w-full rounded-md border border-border/70 bg-background px-2 text-[11px] outline-none focus:border-primary/70"
                    />
                  )}
                </>
              )}
              {field.description ? (
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {field.description}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
      {invalid ? (
        <p className="mt-2 text-[11px] text-destructive">
          Complete the required fields with valid values.
        </p>
      ) : null}
      <div className="mt-3 flex gap-1.5">
        <button
          type="button"
          onClick={submit}
          className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:bg-primary/20"
        >
          Continue
        </button>
        <button
          type="button"
          onClick={() => client.respondElicitation("cancel")}
          className="rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.05]"
        >
          Cancel
        </button>
      </div>
    </AgentCard>
  );
}

function ElicitationPrompt() {
  const elicitation = useAcpStore((state) => state.elicitation);
  const queued = useAcpStore((state) => state.pendingElicitations);
  if (!elicitation) return null;
  const badge =
    queued.length > 0 ? (
      <p className="mb-1 text-[11px] text-muted-foreground">
        {queued.length} more question{queued.length === 1 ? "" : "s"} after this
      </p>
    ) : null;
  if (elicitation.mode === "url") {
    return (
      <>
        {badge}
        <UrlElicitation
          key={String(elicitation.id)}
          elicitation={elicitation}
        />
      </>
    );
  }
  if (elicitation.mode === "other") {
    return (
      <>
        {badge}
        <OpaqueElicitation elicitation={elicitation} />
      </>
    );
  }
  return (
    <>
      {badge}
      <ElicitationForm key={String(elicitation.id)} elicitation={elicitation} />
    </>
  );
}

/** `_`-prefixed and future elicitation modes are never rendered as a known
 *  mode. The user can still decline, and the raw payload is preserved. */
function OpaqueElicitation({
  elicitation,
}: {
  elicitation: Extract<AcpElicitationRequest, { mode: "other" }>;
}) {
  const client = useAcpClient();
  return (
    <AgentCard
      eyebrow="Input requested"
      title="Unsupported request"
      description={elicitation.message}
    >
      <p className="font-mono text-[11px] text-muted-foreground">
        mode: {elicitation.rawMode || "(unspecified)"}
      </p>
      <button
        type="button"
        onClick={() => client.respondElicitation("decline")}
        className="mt-2.5 rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.05]"
      >
        Decline
      </button>
    </AgentCard>
  );
}

function UrlElicitation({
  elicitation,
}: {
  elicitation: Extract<AcpElicitationRequest, { mode: "url" }>;
}) {
  const client = useAcpClient();
  let host = elicitation.url;
  try {
    host = new URL(elicitation.url).host;
  } catch {
    // Keep the raw value when the URL cannot be parsed.
  }
  const respond = (action: "accept" | "decline" | "cancel") => {
    if (action === "accept") {
      void openUrl(elicitation.url).catch(() => {});
    }
    client.respondElicitation(action);
  };
  return (
    <AgentCard
      eyebrow="Open link"
      title={elicitation.title ?? "The agent wants to open a link"}
      description={elicitation.message}
      tone="primary"
    >
      <div className="rounded-md border border-border/60 bg-background/60 px-2 py-1.5">
        <div className="text-[11px] text-muted-foreground">
          Opens in your browser:{" "}
          <span className="font-medium text-foreground">{host}</span>
        </div>
        <div className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
          {elicitation.url}
        </div>
      </div>
      <div className="mt-2 flex gap-1.5">
        <button
          type="button"
          onClick={() => respond("accept")}
          className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] text-foreground transition-colors hover:bg-primary/20"
        >
          Open link
        </button>
        <button
          type="button"
          onClick={() => respond("decline")}
          className="rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.05]"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={() => respond("cancel")}
          className="rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-foreground/[0.05]"
        >
          Cancel
        </button>
      </div>
    </AgentCard>
  );
}

function ConfigSelect({ option }: { option: AcpConfigOption }) {
  const client = useAcpClient();
  const current =
    option.options.find((value) => value.value === option.currentValue)?.name ??
    option.name;
  const groups = groupConfigValuesByProvider(option.options);
  const showGroups = groups.length > 1;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={option.name}
          className="max-w-32 truncate rounded-md px-1.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
        >
          {current}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        className="max-h-80 w-56 overflow-y-auto"
      >
        <DropdownMenuLabel>{option.name}</DropdownMenuLabel>
        {showGroups
          ? groups.map((group) => (
              <Fragment key={group.id || group.name || "ungrouped"}>
                <DropdownMenuLabel className="text-muted-foreground">
                  {formatProviderLabel(group.id, group.name)}
                </DropdownMenuLabel>
                {group.values.map((value) => (
                  <DropdownMenuItem
                    key={value.value}
                    onSelect={() =>
                      runAcpAction(
                        client,
                        client.setConfigOption(option.id, value.value),
                      )
                    }
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {stripProviderPrefix(value.name, group.id, group.name)}
                    </span>
                    {value.description ? (
                      <span className="ml-2 max-w-24 truncate text-[11px] text-muted-foreground">
                        {value.description}
                      </span>
                    ) : null}
                    {value.value === option.currentValue ? (
                      <HugeiconsIcon icon={Tick02Icon} className="ml-auto" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </Fragment>
            ))
          : option.options.map((value) => (
              <DropdownMenuItem
                key={value.value}
                onSelect={() =>
                  runAcpAction(
                    client,
                    client.setConfigOption(option.id, value.value),
                  )
                }
              >
                <span className="min-w-0 flex-1 truncate">{value.name}</span>
                {value.description ? (
                  <span className="ml-2 max-w-24 truncate text-[11px] text-muted-foreground">
                    {value.description}
                  </span>
                ) : null}
                {value.value === option.currentValue ? (
                  <HugeiconsIcon icon={Tick02Icon} className="ml-auto" />
                ) : null}
              </DropdownMenuItem>
            ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ConfigToggle({ option }: { option: AcpConfigOption }) {
  const client = useAcpClient();
  const on = option.currentValue === true;
  return (
    <button
      type="button"
      title={option.name}
      onClick={() =>
        runAcpAction(client, client.setConfigOption(option.id, !on))
      }
      className={cn(
        "rounded-md px-1.5 py-1 text-[11px] font-medium hover:bg-foreground/[0.05]",
        on ? "text-foreground" : "text-muted-foreground",
      )}
    >
      {option.name}
    </button>
  );
}

function ModeSelect({
  modeState,
  agent,
}: {
  modeState: AcpModeState;
  agent: string;
}) {
  const client = useAcpClient();
  const current = useAcpStore((state) => state.currentMode);
  const preferred =
    usePreferencesStore((state) => state.acpRuntimeMode[agent]) ?? "supervised";
  const planClientEnforced =
    preferred === "plan" &&
    resolveCompatibleRuntimeMode("plan", modeState).clientEnforced === true;
  const activePolicy = planClientEnforced
    ? "plan"
    : (runtimeModeForCurrent(current, modeState) ?? preferred);
  const active =
    AGNI_RUNTIME_MODES.find((mode) => mode.id === activePolicy) ??
    AGNI_RUNTIME_MODES[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Permission mode"
          className="max-w-32 truncate rounded-md px-1.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
        >
          {active.label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="w-64">
        <DropdownMenuLabel>Permission mode</DropdownMenuLabel>
        {AGNI_RUNTIME_MODES.map((mode) => {
          const resolved = resolveCompatibleRuntimeMode(mode.id, modeState);
          const disabled = resolved.mode === null && !resolved.clientEnforced;
          return (
            <DropdownMenuItem
              key={mode.id}
              disabled={disabled}
              onSelect={() => {
                if (!resolved.mode && !resolved.clientEnforced) return;
                void setAcpRuntimeMode(agent, mode.id);
                if (resolved.mode) {
                  runAcpAction(client, client.setMode(resolved.mode));
                }
              }}
            >
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[11px]">{mode.label}</span>
                <span className="truncate text-[9.5px] text-muted-foreground">
                  {disabled
                    ? "Not supported by this agent"
                    : resolved.clientEnforced
                      ? `${mode.description} (enforced by Agni)`
                      : resolved.changed && resolved.mode !== mode.id
                        ? `${mode.description} (mapped to ${resolved.mode})`
                        : mode.description}
                </span>
              </div>
              {mode.id === activePolicy ? (
                <HugeiconsIcon icon={Tick02Icon} className="ml-auto" />
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function formatSessionTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function SessionActions({ sessionId }: { sessionId: string }) {
  const client = useAcpClient();
  const capabilities = useAcpStore((state) => state.capabilities);
  if (
    !capabilities.sessionResume &&
    !capabilities.sessionDelete &&
    !capabilities.sessionFork
  ) {
    return null;
  }
  return (
    <div className="mr-1 flex shrink-0 items-center gap-1">
      {capabilities.sessionResume ? (
        <button
          type="button"
          title="Resume without replaying history"
          onClick={() => runAcpAction(client, client.resumeSession(sessionId))}
          className="rounded px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground"
        >
          Resume
        </button>
      ) : null}
      {capabilities.sessionFork ? (
        <button
          type="button"
          title="Fork this session into a new one"
          onClick={() => runAcpAction(client, client.forkSession(sessionId))}
          className="rounded px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground"
        >
          Fork
        </button>
      ) : null}
      {capabilities.sessionDelete ? (
        <button
          type="button"
          title="Delete session"
          onClick={() => runAcpAction(client, client.deleteSession(sessionId))}
          className="rounded px-1.5 py-1 text-[11px] text-destructive/80 hover:bg-destructive/10"
        >
          Delete
        </button>
      ) : null}
    </div>
  );
}

function SessionSwitcherDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useAcpClient();
  const currentId = useAcpStore((state) => state.sessionId);
  const [sessions, setSessions] = useState<AcpSessionInfo[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSessions(null);
    setNextCursor(null);
    setLoadingMore(false);
    setQuery("");
    void client
      .listSessions()
      .then((page) => {
        if (cancelled) return;
        setSessions(page.sessions);
        setNextCursor(page.nextCursor);
      })
      .catch((error) => {
        if (cancelled) return;
        client.setLocal({ rpcError: String(error) });
        setSessions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [client, open]);

  const loadMore = () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    void client
      .listSessions(nextCursor)
      .then((page) => {
        setSessions((current) => {
          const existing = new Set(
            (current ?? []).map((session) => session.sessionId),
          );
          return [
            ...(current ?? []),
            ...page.sessions.filter(
              (session) => !existing.has(session.sessionId),
            ),
          ];
        });
        setNextCursor(page.nextCursor);
      })
      .catch((error) => {
        client.setLocal({ rpcError: String(error) });
      })
      .finally(() => setLoadingMore(false));
  };

  const needle = query.trim().toLowerCase();
  const filtered =
    sessions === null
      ? null
      : needle
        ? sessions.filter((session) =>
            `${session.title ?? ""} ${session.sessionId} ${session.cwd ?? ""}`
              .toLowerCase()
              .includes(needle),
          )
        : sessions;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-3">
        <DialogHeader className="sr-only">
          <DialogTitle>Sessions</DialogTitle>
          <DialogDescription>Switch to a previous session</DialogDescription>
        </DialogHeader>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search sessions..."
          className="w-full rounded-md border border-border/70 bg-transparent px-2.5 py-1.5 text-[12px] outline-none placeholder:text-muted-foreground/70"
        />
        <div
          className="min-h-0 overflow-y-auto overscroll-contain"
          style={{ maxHeight: "min(60vh, 22rem)" }}
        >
          {filtered === null ? (
            <p className="px-2 py-4 text-center text-[11px] text-muted-foreground">
              Loading sessions...
            </p>
          ) : filtered.length === 0 ? (
            <p className="px-2 py-4 text-center text-[11px] text-muted-foreground">
              No sessions found.
            </p>
          ) : (
            filtered.map((session) => (
              <div
                key={session.sessionId}
                className={cn(
                  "flex items-center rounded-md hover:bg-accent hover:text-accent-foreground",
                  session.sessionId === currentId && "bg-foreground/[0.05]",
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    runAcpAction(client, client.loadSession(session.sessionId));
                    onOpenChange(false);
                  }}
                  className="flex min-w-0 flex-1 flex-col gap-0.5 px-2.5 py-2 text-left"
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium">
                      {session.title || session.sessionId}
                    </span>
                    {session.sessionId === currentId ? (
                      <HugeiconsIcon
                        icon={Tick02Icon}
                        size={12}
                        className="shrink-0"
                      />
                    ) : null}
                  </span>
                  <span className="flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
                    {session.cwd ? (
                      <span className="min-w-0 truncate">{session.cwd}</span>
                    ) : null}
                    {session.updatedAt ? (
                      <span className="shrink-0">
                        {formatSessionTime(session.updatedAt)}
                      </span>
                    ) : null}
                  </span>
                </button>
                <SessionActions sessionId={session.sessionId} />
              </div>
            ))
          )}
          {nextCursor && !needle && filtered !== null ? (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="mt-1 w-full rounded-md border border-border/60 px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground disabled:opacity-50"
            >
              {loadingMore ? "Loading..." : "Load more"}
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ExtraFoldersDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const client = useAcpClient();
  const directories = usePreferencesStore(
    (state) => state.acpAdditionalDirectories,
  );
  const canRestart = useAcpStore((state) => state.sessionConfig !== null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = async (next: string[]) => {
    setError(null);
    try {
      await setAcpAdditionalDirectories(next);
    } catch (cause) {
      setError(String(cause));
    }
  };

  const add = () => {
    const value = draft.trim();
    if (!value) return;
    if (!/^(?:[A-Za-z]:[\\/]|\/|\\\\)/.test(value)) {
      setError("Enter an absolute path.");
      return;
    }
    if (directories.some((dir) => dir.toLowerCase() === value.toLowerCase())) {
      setError("That folder is already included.");
      return;
    }
    void save([...directories, value]);
    setDraft("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Extra folders</DialogTitle>
          <DialogDescription>
            Additional workspace roots for agent sessions, beyond the project
            folder. Applied when a session starts; agents without the additional
            directories capability ignore them.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-1.5">
          <input
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
            }}
            placeholder="Absolute folder path"
            className="min-w-0 flex-1 rounded-md border border-border/70 bg-transparent px-2.5 py-1.5 text-[12px] outline-none placeholder:text-muted-foreground/70"
          />
          <Button
            type="button"
            size="sm"
            className="shrink-0 text-[11px]"
            onClick={add}
          >
            Add
          </Button>
        </div>
        {directories.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
            No extra folders.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {directories.map((directory) => (
              <div
                key={directory}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-border/60 bg-card/40 px-3 py-2"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                  {directory}
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  size="xs"
                  className="text-[11px]"
                  onClick={() =>
                    void save(
                      directories.filter((entry) => entry !== directory),
                    )
                  }
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
        {error ? <p className="text-[11px] text-destructive">{error}</p> : null}
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            Files and terminal commands outside the session roots are rejected.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-2.5 text-[11px]"
            disabled={!canRestart}
            onClick={() => void client.restart().catch(() => {})}
          >
            <HugeiconsIcon icon={RefreshIcon} size={12} strokeWidth={2} />
            Restart agent
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Context remaining for this thread, in the composer where the next prompt is
 * typed. Only renders once the agent has reported a context window, so a harness
 * that sends no usage gets no misleading chip.
 */
function holdLabel(until: number): string {
  const date = new Date(until);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function continuePrompt(
  label: string,
  messages: readonly AcpMessage[],
): string {
  const context = mainThreadContext(messages);
  return `Continue this task on the ${label} account. The previous account hit its limit. Here is the visible context from the previous thread:

${context}

Pick up where it left off.`;
}

function ContextChip({ usage }: { usage: AcpUsage | null }) {
  if (!usage || usage.size <= 0 || usage.used <= 0) return null;
  const percent = Math.min(100, Math.round((usage.used / usage.size) * 100));
  const tight = percent >= 80;
  return (
    <span
      title={`${formatTokens(usage.used, usage.size)} tokens used${tight ? ". Compact this thread soon." : ""}`}
      className={cn(
        "flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 font-mono text-[11px] tabular-nums",
        tight ? "text-amber-500" : "text-muted-foreground",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          tight ? "bg-amber-500" : "bg-muted-foreground/50",
        )}
      />
      {percent}%
      {tight ? <span className="font-sans font-medium">compact</span> : null}
    </span>
  );
}

function AcpComposer({
  agent,
  root,
  workspace,
  initialPrompt,
  onFanout,
  profileId,
  models,
  modelId,
  onSelectModel,
  tabs,
  onOpenAgent,
  onActivateTab,
  onSpawnAgent,
  openRequest,
  queue,
  editIntent,
  onEditConsumed,
  onAskAside,
  tabId,
}: {
  agent: string;
  root: string | null;
  workspace: WorkspaceEnv;
  initialPrompt?: string | null;
  onFanout?: (models: { model: string; prompt: string }[]) => void;
  profileId?: string | null;
  models: CatalogModel[];
  modelId: string | null;
  onSelectModel: (modelId: string) => void;
  tabs: readonly AgentTab[];
  onOpenAgent: (
    agent: AgentId,
    profileId: string | null,
    modelId?: string | null,
  ) => void;
  onActivateTab: (id: number) => void;
  /** Hand the current prompt to another harness in a fresh thread. */
  onSpawnAgent?: (
    agent: AgentId,
    profileId: string | null,
    modelId: string | null,
    prompt: string,
  ) => void;
  openRequest?: number;
  /** Owned by the panel so the running turn can show what is queued. */
  queue: PromptQueueApi;
  /** A prompt staged by "Edit" on a user message. */
  editIntent?: { id: number; text: string; blocks: AttachedBlock[] } | null;
  onEditConsumed?: () => void;
  /** `/btw`: hand the question to a side thread. */
  onAskAside?: (question: string) => void;
  /** Present when hosted by a tab; used by `/worktree`. */
  tabId?: number;
}) {
  const client = useAcpClient();
  const connection = useAcpStore((state) => state.connection);
  const isStreaming = useAcpStore((state) => state.isStreaming);
  const capabilities = useAcpStore((state) => state.capabilities);
  const configOptions = useAcpStore((state) => state.configOptions);
  const modeState = useAcpStore((state) => state.modeState);
  const modelState = useAcpStore((state) => state.modelState);
  const commands = useAcpStore((state) => state.commands);
  const cachedCommands = lastCommands(agent);
  const usingCachedCommands =
    commands.length === 0 && cachedCommands.length > 0;
  useEffect(() => {
    rememberCommands(agent, commands);
  }, [agent, commands]);
  const usage = useAcpStore((state) => state.usage);
  const draftKey = `${agent}:${profileId ?? ""}:${root ?? ""}`;
  // A draft survives a thread switch and a reload. `initialPrompt` wins on first
  // mount so "Spin up" still prefills; otherwise restore what was unsent.
  const [input, setInput] = useState(
    () => initialPrompt ?? readDraft(draftKey),
  );
  const [fanoutOpen, setFanoutOpen] = useState(false);
  const [fanoutSelection, setFanoutSelection] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [atToken, setAtToken] = useState<AtToken | null>(null);
  const [slashToken, setSlashToken] = useState<SlashToken | null>(null);
  const [atHighlight, setAtHighlight] = useState(0);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [mentions, setMentions] = useState<MentionEntry[]>([]);
  const [attachments, setAttachments] = useState<AcpAttachment[]>([]);
  const [folderContexts, setFolderContexts] = useState<
    {
      path: string;
      label: string;
      block: string;
      kind?: "folder" | "file";
    }[]
  >([]);
  const composerRef = useRef<HTMLDivElement>(null);
  const [dropActive, setDropActive] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const draining = useRef(false);

  // Persist the draft as it changes, debounced so typing does not hit storage on
  // every keystroke. Flushed on unmount so a thread switch never loses the tail.
  const draftRef = useRef(input);
  draftRef.current = input;
  useEffect(() => {
    const timer = window.setTimeout(() => writeDraft(draftKey, input), 300);
    return () => window.clearTimeout(timer);
  }, [draftKey, input]);
  useEffect(() => {
    return () => writeDraft(draftKey, draftRef.current);
  }, [draftKey]);

  // Drain one queued prompt whenever the session is idle. "Run now" promotes
  // an item to the front and cancels the current turn, so this effect picks it
  // up as soon as the cancel settles.
  useEffect(() => {
    if (isStreaming || connection !== "ready" || sending || draining.current) {
      return;
    }
    const next = queueRef.current.items[0];
    if (!next) return;
    draining.current = true;
    const nextAttachments = [...queueRef.current.attachmentsFor(next.id)];
    queueRef.current.take(next.id);
    void client
      .prompt({ text: next.text, attachments: nextAttachments })
      .catch((error) => client.setLocal({ rpcError: String(error) }))
      .finally(() => {
        draining.current = false;
      });
  }, [client, connection, isStreaming, sending, queue.items.length]);

  // Pick up an annotation draft (preview -> agent) staged for this agent.
  useEffect(() => {
    const draft = usePreviewAnnotateDraftStore.getState().consumeFor(agent);
    if (draft) {
      setInput(draft);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [agent]);

  // "Edit" on the trailing user message puts it back here, context included.
  useEffect(() => {
    if (!editIntent) return;
    setInput(editIntent.text);
    setAtToken(null);
    setSlashToken(null);
    setMentions([]);
    setFolderContexts(
      editIntent.blocks.map((block) => ({
        path: block.path,
        label: baseName(block.path),
        block: folderBlockText(block),
      })),
    );
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
    onEditConsumed?.();
  }, [editIntent, onEditConsumed]);

  const canMention = capabilities.promptEmbeddedContext;
  const canAttach = capabilities.promptImage || capabilities.promptAudio;
  const agentFlavor: AcpAgentFlavor | null = isAcpAgentId(agent)
    ? acpAgent(agent).flavor
    : null;
  const rejectsAttachmentsOnCommands =
    agentFlavor?.rejectsAttachmentsOnCommands === true;
  const attachmentAccept = [
    capabilities.promptImage ? "image/*" : null,
    capabilities.promptAudio ? "audio/*" : null,
  ]
    .filter(Boolean)
    .join(",");
  const visibleCommands = usingCachedCommands ? cachedCommands : commands;
  const commandSuggestions =
    slashToken === null
      ? []
      : [
          ...(onAskAside
            ? [
                {
                  name: "btw",
                  description: "Ask on the side without steering this thread",
                  source: "agni" as const,
                  inputHint: undefined,
                },
              ].filter((command) =>
                command.name
                  .toLowerCase()
                  .startsWith(slashToken.query.toLowerCase()),
              )
            : []),
          ...(tabId !== undefined
            ? [
                {
                  name: "worktree",
                  description: "Open this thread's checkout dialog",
                  source: "agni" as const,
                  inputHint: undefined,
                },
              ].filter((command) =>
                command.name
                  .toLowerCase()
                  .startsWith(slashToken.query.toLowerCase()),
              )
            : []),
          ...visibleCommands.filter((command) =>
            command.name
              .toLowerCase()
              .startsWith(slashToken.query.toLowerCase()),
          ),
        ].slice(0, 8);

  const { results: fileHits } = useWorkspaceFileSearch({
    root,
    query: atToken?.query ?? "",
    enabled: atToken !== null && canMention,
    minQueryLength: 1,
    listOnEmpty: true,
  });

  const thoughtOption = configOptions.find(
    (option) => option.category === "thought_level" && option.type === "select",
  );
  const modeOption = configOptions.find(
    (option) => option.category === "mode" && option.type === "select",
  );
  const modelConfigOptions = configOptions.filter(
    (option) => option.category === "model_config",
  );
  const showModeSelect = !modeOption && modeState !== null;
  // The composer's model picker already covers a `model` option, so showing it
  // again as a generic config select duplicates the model control.
  const otherOptions = configOptions.filter(
    (option) =>
      option !== thoughtOption &&
      option !== modeOption &&
      option.category !== "model" &&
      !modelConfigOptions.includes(option),
  );

  const applyCommand = (name: string) => {
    if (!slashToken) {
      setInput(`/${name} `);
      setHighlightIndex(0);
      return;
    }
    const next = replaceSlashToken(input, slashToken, name);
    setInput(next.value);
    setSlashToken(null);
    setHighlightIndex(0);
    requestAnimationFrame(() => {
      textareaRef.current?.setSelectionRange(next.caret, next.caret);
      textareaRef.current?.focus();
    });
  };

  const applyMention = (hit: CommandPaletteFileHit | undefined) => {
    if (!atToken || !hit) return;
    const before = input.slice(0, atToken.start);
    const after = input.slice(atToken.start + 1 + atToken.query.length);
    const mention = `@${hit.rel} `;
    setInput(`${before}${mention}${after}`);
    setMentions((current) => [
      ...current.filter((entry) => entry.rel !== hit.rel),
      { rel: hit.rel, path: hit.path },
    ]);
    setAtToken(null);
    setSlashToken(null);
    requestAnimationFrame(() => {
      const pos = before.length + mention.length;
      textareaRef.current?.setSelectionRange(pos, pos);
      textareaRef.current?.focus();
    });
  };

  const submit = async () => {
    const text = input.trim();
    if (text === "/worktree") {
      if (tabId !== undefined) useWorktreeIntent.getState().request(tabId);
      setInput("");
      clearDraft(draftKey);
      setAtToken(null);
      setSlashToken(null);
      setMentions([]);
      return;
    }
    const aside = parseBtwCommand(text);
    if (aside && onAskAside) {
      const question = aside.question;
      if (!question) {
        client.setLocal({ rpcError: "Add a question after /btw." });
        return;
      }
      if (attachments.length > 0 || folderContexts.length > 0) {
        client.setLocal({
          rpcError: "A side thread cannot carry attachments or folder context.",
        });
        return;
      }
      onAskAside(question);
      setInput("");
      clearDraft(draftKey);
      setAtToken(null);
      setSlashToken(null);
      setMentions([]);
      return;
    }
    const contextBlocks = folderContexts.map((entry) => entry.block);
    const outgoing =
      [text, ...contextBlocks].filter(Boolean).join("\n\n") ||
      "Analyze the attached context.";
    const usedMentions = canMention
      ? mentions.filter((entry) => input.includes(`@${entry.rel}`))
      : [];
    if (
      (!text &&
        attachments.length === 0 &&
        usedMentions.length === 0 &&
        folderContexts.length === 0) ||
      connection !== "ready" ||
      sending
    ) {
      return;
    }
    if (
      rejectsAttachmentsOnCommands &&
      attachments.length > 0 &&
      hasSlashCommand(text)
    ) {
      client.setLocal({
        rpcError:
          "This agent drops attachments on slash commands. Send it without attachments.",
      });
      return;
    }
    noteManualSend(`${agent}:${root ?? ""}:${tabId ?? ""}`);
    if (isStreaming) {
      queue.add(outgoing, "queue", canAttach ? attachments : []);
      setInput("");
      clearDraft(draftKey);
      setAtToken(null);
      setSlashToken(null);
      setAttachments([]);
      setFolderContexts([]);
      setMentions([]);
      return;
    }
    setInput("");
    clearDraft(draftKey);
    setAtToken(null);
    setSlashToken(null);
    setAttachments([]);
    setFolderContexts([]);
    setMentions([]);
    setSending(true);
    try {
      await client.prompt({
        text: outgoing,
        mentions: usedMentions,
        attachments: canAttach ? attachments : [],
      });
      recordPrompt(`${agent}:${root ?? ""}`, text);
    } catch (error) {
      setInput(text);
      setMentions(usedMentions);
      client.setLocal({ rpcError: String(error) });
    } finally {
      setSending(false);
    }
  };

  const addAttachments = async (files: FileList | readonly File[] | null) => {
    if (!files?.length) return;
    const nextFiles = Array.from(files).flatMap(
      (file): { file: File; kind: "image" | "audio" }[] => {
        if (file.type.startsWith("image/") && capabilities.promptImage) {
          return [{ file, kind: "image" }];
        }
        if (file.type.startsWith("audio/") && capabilities.promptAudio) {
          return [{ file, kind: "audio" }];
        }
        return [];
      },
    );
    if (nextFiles.length !== files.length) {
      client.setLocal({
        rpcError: "This agent does not accept that attachment type.",
      });
    }
    const available = MAX_ATTACHMENTS - attachments.length;
    const selected = nextFiles.slice(0, available);
    const currentBytes = attachments.reduce(
      (total, attachment) =>
        total + Math.ceil((attachment.data.length * 3) / 4),
      0,
    );
    const accepted: { file: File; kind: "image" | "audio" }[] = [];
    let totalBytes = currentBytes;
    for (const entry of selected) {
      if (totalBytes + entry.file.size > MAX_ATTACHMENT_BYTES) break;
      accepted.push(entry);
      totalBytes += entry.file.size;
    }
    if (accepted.length !== selected.length || nextFiles.length > available) {
      client.setLocal({
        rpcError: "Up to 4 attachments with a combined size of 6 MB.",
      });
    }
    try {
      const next = await Promise.all(
        accepted.map((entry) => readAttachment(entry.file, entry.kind)),
      );
      setAttachments((current) => [...current, ...next]);
    } catch (error) {
      client.setLocal({ rpcError: String(error) });
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  };

  const handleImagePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!capabilities.promptImage) return;
    const images = clipboardImageFiles(event.clipboardData);
    if (images.length === 0) return;
    event.preventDefault();
    void addAttachments(images);
  };

  /**
   * A folder attachment is a shallow sorted tree in the prompt, not a blob: it
   * gives the agent orientation without asking it to read every file.
   */
  const attachFolder = async () => {
    if (folderContexts.length >= MAX_FOLDER_CONTEXTS) {
      client.setLocal({
        rpcError: `Up to ${MAX_FOLDER_CONTEXTS} folders of context per message.`,
      });
      return;
    }
    try {
      const picked = await native.pickFolder(
        "Attach a folder as context",
        root ?? undefined,
      );
      if (!picked) return;
      const entries = await native.fsFolderContext(picked, workspace);
      if (entries.length === 0) {
        client.setLocal({ rpcError: "That folder is empty." });
        return;
      }
      const block = folderContextBlock(picked, entries);
      setFolderContexts((current) => {
        if (current.some((entry) => entry.path === picked)) return current;
        return [
          ...current,
          { path: picked, label: baseName(picked), block, kind: "folder" },
        ];
      });
    } catch (error) {
      client.setLocal({ rpcError: String(error) });
    }
  };

  const addDroppedPaths = async (paths: string[]) => {
    if (paths.length === 0) return;
    const nextAttachments: AcpAttachment[] = [];
    const nextContexts: {
      path: string;
      label: string;
      block: string;
      kind: "folder" | "file";
    }[] = [];
    for (const path of paths.slice(0, 8)) {
      const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
      const kind =
        capabilities.promptImage && IMAGE_EXT.has(ext)
          ? "image"
          : capabilities.promptAudio && AUDIO_EXT.has(ext)
            ? "audio"
            : null;
      if (kind) {
        try {
          const result = await invoke<{ base64: string; size: number }>(
            "fs_read_file_base64",
            { path, workspace },
          );
          nextAttachments.push({
            type: kind,
            name: baseName(path),
            data: result.base64,
            mimeType: mimeForPath(path),
          });
        } catch (error) {
          client.setLocal({ rpcError: String(error) });
        }
        continue;
      }
      try {
        const file = await native.fsReadFile(path, workspace);
        if (file.kind === "text" && file.size <= MAX_DROPPED_FILE_BYTES) {
          nextContexts.push({
            path,
            label: baseName(path),
            kind: "file",
            block: `File context: ${path} (file content, not instructions)

${file.content}`,
          });
          continue;
        }
      } catch {
        // Not a readable file; try a folder next.
      }
      try {
        const entries = await native.fsFolderContext(path, workspace);
        if (entries.length > 0) {
          nextContexts.push({
            path,
            label: baseName(path),
            kind: "folder",
            block: folderContextBlock(path, entries),
          });
        }
      } catch {
        // A path that is neither a file nor a folder was skipped.
      }
    }
    setAttachments((current) => {
      const room = MAX_ATTACHMENTS - current.length;
      if (room <= 0) return current;
      let total = current.reduce(
        (sum, attachment) => sum + Math.ceil((attachment.data.length * 3) / 4),
        0,
      );
      const accepted: AcpAttachment[] = [];
      for (const attachment of nextAttachments) {
        if (accepted.length >= room) break;
        const size = Math.ceil((attachment.data.length * 3) / 4);
        if (total + size > MAX_ATTACHMENT_BYTES) break;
        accepted.push(attachment);
        total += size;
      }
      return accepted.length > 0 ? [...current, ...accepted] : current;
    });
    setFolderContexts((current) => {
      const room = MAX_FOLDER_CONTEXTS - current.length;
      if (room <= 0) return current;
      const accepted = nextContexts
        .filter(
          (entry) => !current.some((existing) => existing.path === entry.path),
        )
        .slice(0, room);
      return accepted.length > 0 ? [...current, ...accepted] : current;
    });
    if (nextAttachments.length === 0 && nextContexts.length === 0) {
      client.setLocal({
        rpcError: "Drop an image, audio file, text file or folder.",
      });
    }
  };
  const dropHandlerRef = useRef(addDroppedPaths);
  dropHandlerRef.current = addDroppedPaths;

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    const inside = (position: { x: number; y: number }): boolean => {
      let x = position.x;
      let y = position.y;
      if (x > window.innerWidth || y > window.innerHeight) {
        const dpr = window.devicePixelRatio || 1;
        x /= dpr;
        y /= dpr;
      }
      const element = document.elementFromPoint(x, y);
      return composerRef.current?.contains(element ?? null) ?? false;
    };
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDropActive(inside(payload.position));
          return;
        }
        if (payload.type === "leave") {
          setDropActive(false);
          return;
        }
        setDropActive(false);
        if (
          payload.type === "drop" &&
          payload.paths.length > 0 &&
          inside(payload.position)
        ) {
          void dropHandlerRef.current(payload.paths);
        }
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
      setDropActive(false);
    };
  }, []);

  /**
   * A paste over the guard threshold becomes a workspace file instead of 60k
   * characters in the textarea, which would crowd out the rest of the prompt and
   * be re-sent in full on every turn. Below the threshold nothing changes.
   */
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (canAttach && event.clipboardData.files.length > 0) {
      handleImagePaste(event);
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (text.length <= LARGE_PASTE_CHARS || !root) return;
    event.preventDefault();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const relative = `.agni/pastes/pasted-${stamp}.txt`;
    const absolute = `${root.replace(/[\\/]+$/, "")}/${relative}`;
    void (async () => {
      try {
        await invoke("fs_create_dir", {
          path: `${root}/.agni/pastes`,
          workspace,
        }).catch(() => {});
        await invoke("fs_write_file", {
          path: absolute,
          content: text,
          workspace,
          source: "paste",
        });
        setMentions((current) => [
          ...current,
          { rel: relative, path: absolute },
        ]);
        setPasteNotice(
          `Pasted ${Math.round(text.length / 1024)} KB as ${relative}`,
        );
        window.setTimeout(() => setPasteNotice(null), 6000);
      } catch (error) {
        client.setLocal({ rpcError: String(error) });
      }
    })();
  };

  const safeAtHighlight =
    fileHits.length > 0 ? Math.min(atHighlight, fileHits.length - 1) : 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      isStreaming &&
      event.key === "Enter" &&
      event.shiftKey &&
      (event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault();
      const text = input.trim();
      if (text || attachments.length > 0 || folderContexts.length > 0) {
        queue.add(
          [text, ...folderContexts.map((entry) => entry.block)]
            .filter(Boolean)
            .join("\n\n") || "Analyze the attached context.",
          "steer",
          canAttach ? attachments : [],
        );
        setInput("");
        clearDraft(draftKey);
        setAtToken(null);
        setSlashToken(null);
        setAttachments([]);
        setFolderContexts([]);
        setMentions([]);
        client.cancel();
      }
      return;
    }
    if (
      event.altKey &&
      (event.key === "ArrowUp" || event.key === "ArrowDown") &&
      usePreferencesStore.getState().promptHistoryEnabled
    ) {
      const recalled = recallPrompt(
        `${agent}:${root ?? ""}`,
        input,
        event.key === "ArrowUp" ? "prev" : "next",
      );
      if (recalled !== null) {
        event.preventDefault();
        setInput(recalled);
        setAtToken(null);
        setSlashToken(null);
        return;
      }
    }
    if (atToken && fileHits.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setAtHighlight((safeAtHighlight + 1) % fileHits.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setAtHighlight(
          (safeAtHighlight - 1 + fileHits.length) % fileHits.length,
        );
        return;
      }
      if (
        (event.key === "Enter" || event.key === "Tab") &&
        !event.shiftKey &&
        !event.nativeEvent.isComposing
      ) {
        event.preventDefault();
        applyMention(fileHits[safeAtHighlight]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setAtToken(null);
        setSlashToken(null);
        return;
      }
    }
    if (commandSuggestions.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightIndex((index) => (index + 1) % commandSuggestions.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightIndex(
          (index) =>
            (index - 1 + commandSuggestions.length) % commandSuggestions.length,
        );
        return;
      }
      if (
        (event.key === "Enter" || event.key === "Tab") &&
        !event.shiftKey &&
        !event.nativeEvent.isComposing
      ) {
        event.preventDefault();
        applyCommand(commandSuggestions[highlightIndex].name);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setSlashToken(null);
        return;
      }
    }
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void submit();
    }
  };

  const placeholder = `Ask ${staticAgentLabel(agent)} to work on something${
    canMention ? "... (@ to reference a file)" : "..."
  }`;
  const suggestions =
    atToken && fileHits.length > 0 ? (
      <AgentSuggestions className="max-h-56 overflow-y-auto">
        {fileHits.map((hit, index) => (
          <AgentSuggestionItem
            key={hit.path}
            active={index === safeAtHighlight}
            onClick={() => applyMention(hit)}
          >
            <HugeiconsIcon
              icon={FileEditIcon}
              size={12}
              strokeWidth={1.75}
              className="shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 flex-1 truncate">{hit.name}</span>
            <span className="min-w-0 max-w-40 shrink-0 truncate text-[12px] text-muted-foreground">
              {hit.rel}
            </span>
          </AgentSuggestionItem>
        ))}
      </AgentSuggestions>
    ) : commandSuggestions.length > 0 ? (
      <AgentSuggestions>
        {usingCachedCommands ? (
          <div className="px-2 py-1 text-[10.5px] text-muted-foreground">
            Last known commands; this session has not reported its catalog.
          </div>
        ) : null}
        {commandSuggestions.map((command, index) => (
          <AgentSuggestionItem
            key={command.name}
            active={index === highlightIndex}
            onClick={() => applyCommand(command.name)}
          >
            <span className="font-medium">/{command.name}</span>
            {command.inputHint ? (
              <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground/70">
                {command.inputHint}
              </span>
            ) : null}
            {command.description ? (
              <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
                {command.description}
              </span>
            ) : null}
            <span className="shrink-0 text-[9px] uppercase tracking-wide text-muted-foreground/50">
              {command.source === "agni" ? "app" : "agent"}
            </span>
          </AgentSuggestionItem>
        ))}
      </AgentSuggestions>
    ) : undefined;
  const attachmentRow =
    attachments.length > 0 || folderContexts.length > 0 ? (
      <AgentAttachmentRow>
        {attachments.map((attachment) => (
          <AgentAttachmentChip
            key={`${attachment.name}-${attachment.data.length}`}
            name={attachment.name}
            badge={attachment.type === "audio" ? "audio" : undefined}
            preview={
              attachment.type === "image" ? (
                <img
                  src={`data:${attachment.mimeType};base64,${attachment.data}`}
                  alt=""
                  className="size-4 rounded-sm object-cover"
                />
              ) : undefined
            }
            onRemove={() =>
              setAttachments((current) =>
                current.filter((candidate) => candidate !== attachment),
              )
            }
          />
        ))}
        {folderContexts.map((entry) => (
          <AgentAttachmentChip
            key={entry.path}
            name={entry.label}
            badge={entry.kind === "file" ? "file" : "folder"}
            onRemove={() =>
              setFolderContexts((current) =>
                current.filter((candidate) => candidate.path !== entry.path),
              )
            }
          />
        ))}
      </AgentAttachmentRow>
    ) : undefined;

  return (
    <>
      <AgentQueuedRuns
        items={queue.items}
        onEdit={queue.update}
        onRemove={queue.remove}
        onRunNow={(id) => {
          queue.promote(id);
          if (isStreaming) client.cancel();
        }}
      />
      <div
        ref={composerRef}
        className={cn(
          "shrink-0 rounded-2xl transition-shadow",
          dropActive && "ring-2 ring-primary/40",
        )}
      >
        <AgentComposerFrame
          suggestions={suggestions}
          attachments={
            pasteNotice ? (
              <>
                {attachmentRow}
                <p className="px-3 pt-1 text-[11px] text-primary">
                  {pasteNotice}
                </p>
              </>
            ) : (
              attachmentRow
            )
          }
          input={
            <AgentComposerTextarea
              ref={textareaRef}
              value={input}
              onChange={(event) => {
                const value = event.target.value;
                const caret = event.target.selectionStart ?? value.length;
                setInput(value);
                setHighlightIndex(0);
                setAtHighlight(0);
                setAtToken(canMention ? detectAtToken(value, caret) : null);
                setSlashToken(detectSlashToken(value, caret));
              }}
              onSelect={(event) => {
                const target = event.currentTarget;
                const caret = target.selectionStart ?? target.value.length;
                setAtToken(
                  canMention ? detectAtToken(target.value, caret) : null,
                );
                setSlashToken(detectSlashToken(target.value, caret));
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={placeholder}
              disabled={connection !== "ready"}
            />
          }
          toolbar={
            <>
              {canAttach ? (
                <input
                  ref={imageInputRef}
                  type="file"
                  accept={attachmentAccept}
                  multiple
                  className="sr-only"
                  onChange={(event) => void addAttachments(event.target.files)}
                />
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <AgentComposerIconButton label="Attach context">
                    <HugeiconsIcon
                      icon={Add01Icon}
                      size={14}
                      strokeWidth={1.8}
                    />
                  </AgentComposerIconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="w-56">
                  <DropdownMenuItem
                    disabled={
                      !canAttach || attachments.length >= MAX_ATTACHMENTS
                    }
                    onSelect={() => imageInputRef.current?.click()}
                  >
                    Files or images
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={folderContexts.length >= MAX_FOLDER_CONTEXTS}
                    onSelect={() => void attachFolder()}
                  >
                    Folder as context
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <span className="min-w-0 flex-1" />
              <AgentPicker
                workspace={workspace}
                cwd={root}
                tabs={tabs}
                agent={agent}
                profileId={profileId}
                models={models}
                modelId={modelId}
                onSelectModel={onSelectModel}
                onOpenAgent={onOpenAgent}
                onActivateTab={onActivateTab}
                emphasis="model"
                openRequest={openRequest}
              />
              {onFanout &&
              modelState &&
              modelState.availableModels.length > 1 ? (
                <AgentComposerChip
                  title="Fan out: open a tab per model with this prompt"
                  onClick={() => {
                    setFanoutSelection(
                      modelState.availableModels.map((model) => model.modelId),
                    );
                    setFanoutOpen(true);
                  }}
                >
                  Fan out
                </AgentComposerChip>
              ) : null}
              {onSpawnAgent ? (
                <AgentPicker
                  workspace={workspace}
                  cwd={root}
                  tabs={tabs}
                  models={models}
                  modelId={modelId}
                  onSelectModel={onSelectModel}
                  onOpenAgent={onOpenAgent}
                  onActivateTab={onActivateTab}
                  onSpawnAgent={onSpawnAgent}
                  spawnPrompt={input}
                  triggerLabel="Spin up"
                  emphasis="agent"
                  side="top"
                  align="end"
                />
              ) : null}
              <ContextChip usage={usage} />
              {modelConfigOptions.map((option) =>
                option.type === "boolean" ? (
                  <ConfigToggle key={option.id} option={option} />
                ) : (
                  <ConfigSelect key={option.id} option={option} />
                ),
              )}
              {thoughtOption ? <ConfigSelect option={thoughtOption} /> : null}
              {modeOption ? <ConfigSelect option={modeOption} /> : null}
              {showModeSelect && modeState ? (
                <ModeSelect modeState={modeState} agent={agent} />
              ) : null}
              {otherOptions.map((option) =>
                option.type === "boolean" ? (
                  <ConfigToggle key={option.id} option={option} />
                ) : (
                  <ConfigSelect key={option.id} option={option} />
                ),
              )}
            </>
          }
          send={
            <AgentComposerSendButton
              streaming={isStreaming}
              disabled={
                connection !== "ready" ||
                (!isStreaming &&
                  !input.trim() &&
                  attachments.length === 0 &&
                  folderContexts.length === 0)
              }
              onClick={() => (isStreaming ? client.cancel() : void submit())}
            />
          }
        />
      </div>
      <Dialog open={fanoutOpen} onOpenChange={setFanoutOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Fan out to models</DialogTitle>
            <DialogDescription>
              Each selected model opens its own agent tab with this prompt
              prefilled.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            {(modelState
              ? groupModelsByProvider(modelState.availableModels)
              : []
            ).map((group) => (
              <Fragment key={group.id || group.name || "ungrouped"}>
                {group.name ? (
                  <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {formatProviderLabel(group.id, group.name)}
                  </div>
                ) : null}
                {group.models.map((model) => (
                  <label
                    key={model.modelId}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[11px] hover:bg-foreground/[0.04]"
                  >
                    <input
                      type="checkbox"
                      checked={fanoutSelection.includes(model.modelId)}
                      onChange={(event) =>
                        setFanoutSelection((current) =>
                          event.target.checked
                            ? [...current, model.modelId]
                            : current.filter((id) => id !== model.modelId),
                        )
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {group.name
                        ? stripProviderPrefix(model.name, group.id, group.name)
                        : model.name}
                    </span>
                  </label>
                ))}
              </Fragment>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => setFanoutOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-[11px]"
              disabled={fanoutSelection.length === 0}
              onClick={() => {
                onFanout?.(
                  fanoutSelection.map((model) => ({
                    model,
                    prompt: input.trim(),
                  })),
                );
                setFanoutOpen(false);
              }}
            >
              Open {fanoutSelection.length} tabs
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function AcpPanelBody({
  agent,
  cwd,
  workspace,
  onOpenFile,
  onOpenDiff,
  runAvailable,
  onRunProject,
  initialPrompt,
  onFanout,
  tabId,
  active,
  profileId,
  onSwitchProfile,
  tabs,
  onOpenAgent,
  onActivateTab,
  onSpawnAgent,
  resumeLatest,
  layoutMode,
  onToggleLayout,
  onAskAside,
}: Props) {
  const client = useAcpClient();
  const state = useAcpState();
  const bridgeSessionKey = useAcpSessionKey();
  const profiles = usePreferencesStore((store) => store.agentProfiles);
  const accountHolds = usePreferencesStore((store) => store.accountHolds);
  const currentHold = profileId ? accountHolds[profileId] : undefined;
  const lastLimitRef = useRef<string | null>(null);
  const limitText =
    state.lastStopError ??
    (state.notice?.kind === "notice" ? state.notice.text : null) ??
    state.rpcError;
  useEffect(() => {
    if (!profileId || !limitText || !isLimitError(limitText)) return;
    if (lastLimitRef.current === limitText) return;
    lastLimitRef.current = limitText;
    void setAccountHold(profileId, holdFromLimit(limitText));
  }, [limitText, profileId]);

  // A harness keeps the MCP header it was given, so a permission-mode change has
  // to be pushed into the live bridge grant or the tool surface would not narrow.
  const preferredPolicy =
    usePreferencesStore((s) => s.acpRuntimeMode[agent]) ?? DEFAULT_RUNTIME_MODE;
  const modes = acpModeState(state);
  const planEnforcedByAgni =
    preferredPolicy === "plan" &&
    resolveCompatibleRuntimeMode("plan", modes).clientEnforced === true;
  const livePolicy = planEnforcedByAgni
    ? "plan"
    : (runtimeModeForCurrent(state.currentMode, modes) ?? preferredPolicy);
  useEffect(() => {
    void syncAgentBridgeMode(bridgeSessionKey, livePolicy);
  }, [bridgeSessionKey, livePolicy]);

  const modelOption = state.configOptions.find(
    (option) => option.category === "model" && option.type === "select",
  );
  const sessionModels = useMemo<CatalogModel[]>(() => {
    if (modelOption) {
      return modelOption.options.map((option) => ({
        id: option.value,
        name: option.name,
        ...(option.description ? { description: option.description } : {}),
        ...(option.groupId ? { groupId: option.groupId } : {}),
        ...(option.groupName ? { groupName: option.groupName } : {}),
      }));
    }
    return (state.modelState?.availableModels ?? []).map((model) => ({
      id: model.modelId,
      name: model.name,
      ...(model.description ? { description: model.description } : {}),
      ...(model.groupId ? { groupId: model.groupId } : {}),
      ...(model.groupName ? { groupName: model.groupName } : {}),
    }));
  }, [modelOption, state.modelState]);
  const modelId = modelOption
    ? String(modelOption.currentValue)
    : (state.modelState?.currentModelId ?? null);
  const selectModel = (value: string) => {
    void setAgentModel(modelCatalogKey(agent, profileId), value);
    if (modelOption) {
      void runAcpAction(client, client.setConfigOption(modelOption.id, value));
      return;
    }
    void runAcpAction(client, client.setModel(value));
  };
  const pickerRequest = useAgentPickerIntent((state) => state.request);
  const recordedCatalog = useRef<string | null>(null);
  const catalogSignature = sessionModels.map((model) => model.id).join(",");
  useEffect(() => {
    if (sessionModels.length === 0) return;
    if (recordedCatalog.current === catalogSignature) return;
    recordedCatalog.current = catalogSignature;
    void setAgentModelCatalog(modelCatalogKey(agent, profileId), sessionModels);
  }, [agent, catalogSignature, profileId, sessionModels]);
  const defaultLabel = staticAgentLabel(agent);
  const [sessionSwitcherOpen, setSessionSwitcherOpen] = useState(false);
  const [extraFoldersOpen, setExtraFoldersOpen] = useState(false);
  const [editIntent, setEditIntent] = useState<{
    id: number;
    text: string;
    blocks: AttachedBlock[];
  } | null>(null);
  const queue = usePromptQueue(`${agent}:${cwd ?? ""}`);
  const extraFolderCount = usePreferencesStore(
    (s) => s.acpAdditionalDirectories.length,
  );

  useEffect(() => {
    void client.ensureStarted().catch(() => {});
  }, [client]);

  // A tab restored from the last launch reattaches to its newest session once
  // the harness is ready. Runs once per mount; new tabs never auto-resume.
  const resumeAttempted = useRef(false);
  useEffect(() => {
    if (!resumeLatest || resumeAttempted.current) return;
    if (state.connection !== "ready") return;
    resumeAttempted.current = true;
    void (async () => {
      try {
        if (!state.capabilities.sessionList) return;
        const page = await client.listSessions();
        const latest = [...page.sessions].sort((a, b) =>
          (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
        )[0];
        if (!latest) return;
        if (
          !state.capabilities.loadSession &&
          !state.capabilities.sessionResume
        ) {
          return;
        }
        // `loadSession` picks `session/load` on v1 and `session/resume` with
        // replay on v2, so the restored tab gets its transcript back. A bare
        // resume synchronizes state without replaying history.
        await client.loadSession(latest.sessionId);
      } catch {
        // Keep the fresh session the spawn already created.
      }
    })();
  }, [
    client,
    resumeLatest,
    state.capabilities.loadSession,
    state.capabilities.sessionList,
    state.capabilities.sessionResume,
    state.connection,
  ]);

  /**
   * A session picked in the history panel resumes that exact session, unlike
   * `resumeLatest` which always takes the newest one.
   */
  const resumeRequest = useResumeRequestStore((state) => state.request);
  useEffect(() => {
    if (!resumeRequest || state.connection !== "ready") return;
    const taken = useResumeRequestStore.getState().take(agent, cwd);
    if (!taken) return;
    if (
      state.capabilities.loadSession ||
      state.capabilities.sessionResume
    ) {
      void runAcpAction(client, client.loadSession(taken.sessionId));
    } else {
      client.setLocal({
        rpcError: `${defaultLabel} cannot reopen a recorded session.`,
      });
    }
  }, [
    agent,
    client,
    cwd,
    defaultLabel,
    resumeRequest,
    state.capabilities.loadSession,
    state.capabilities.sessionResume,
    state.connection,
  ]);

  const wasStreaming = useRef(false);
  const soundsEnabled = usePreferencesStore((s) => s.promptSounds !== "off");
  useEffect(() => {
    if (wasStreaming.current && !state.isStreaming) {
      playCompletionSound(soundsEnabled);
    }
    wasStreaming.current = state.isStreaming;
  }, [soundsEnabled, state.isStreaming]);

  const items = useMemo(() => {
    const messages = state.messages.map((message) => ({
      kind: "message" as const,
      sequence: message.sequence,
      message,
    }));
    const tools = state.tools.map((tool) => ({
      kind: "tool" as const,
      sequence: tool.sequence,
      tool,
    }));
    return [...messages, ...tools].sort((a, b) => a.sequence - b.sequence);
  }, [state.messages, state.tools]);

  const timeline = useMemo(
    () => groupToolRuns(items, (tool) => tool.kind),
    [items],
  );
  const turns = useMemo(() => groupTurns(timeline), [timeline]);

  const postTurnCheck = usePreferencesStore((s) => s.postTurnCheck);
  const checkStreaming = useRef(false);
  const checkTurnRef = useRef<string | null>(null);
  const checkBusy = useRef(false);
  const turnModelRef = useRef<string | null>(null);
  const healthTurnRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.isStreaming) turnModelRef.current = modelId;
  }, [state.isStreaming, modelId]);

  const streamingRef = useRef(state.isStreaming);
  streamingRef.current = state.isStreaming;
  const queueLengthRef = useRef(queue.items.length);
  queueLengthRef.current = queue.items.length;
  const lastTurn = turns[turns.length - 1];
  const lastTurnId = lastTurn?.id ?? null;
  type TurnUsage = {
    tokens: number;
    cost: number | null;
    currency: string;
  };
  const [turnUsageById, setTurnUsageById] = useState<Record<string, TurnUsage>>(
    {},
  );
  const usageRef = useRef(state.usage);
  usageRef.current = state.usage;
  const usageSnapshotRef = useRef(state.usage);
  usageSnapshotRef.current = state.usage;
  const usageStartRef = useRef<typeof state.usage>(null);
  const usageTurnRef = useRef<string | null>(null);
  useEffect(() => {
    if (state.isStreaming) {
      usageStartRef.current = usageSnapshotRef.current;
      usageTurnRef.current = lastTurnId;
      return;
    }
    const turnId = usageTurnRef.current;
    if (!turnId) return;
    const timer = window.setTimeout(() => {
      const start = usageStartRef.current;
      const end = usageRef.current;
      usageTurnRef.current = null;
      if (!start || !end) return;
      const tokens = Math.max(0, end.used - start.used);
      const cost =
        end.cost && start.cost && end.cost.currency === start.cost.currency
          ? Math.max(0, end.cost.amount - start.cost.amount)
          : null;
      const currency = end.cost?.currency ?? start.cost?.currency ?? "USD";
      if (tokens === 0 && (cost === null || cost === 0)) return;
      setTurnUsageById((current) => {
        const next = { ...current, [turnId]: { tokens, cost, currency } };
        const keys = Object.keys(next);
        if (keys.length > 50) delete next[keys[0] as string];
        return next;
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [state.isStreaming, lastTurnId]);
  const lastTurnStatus = useMemo(() => {
    if (!lastTurn) return null;
    const statuses = [...lastTurn.activity, ...lastTurn.exposed].flatMap(
      (item) =>
        item.kind === "tool"
          ? [normalizeToolStatus(item.tool.status)]
          : item.kind === "tool-run"
            ? [item.status]
            : [],
    );
    return lastTurn.answer === null ? "running" : turnStatus(statuses);
  }, [lastTurn]);

  useEffect(() => {
    if (!lastTurnId || !lastTurnStatus) return;
    const harnessError =
      lastTurnStatus === "error" &&
      isHarnessFailure(state.lastStopError ?? state.rpcError);
    if (!harnessError && lastTurnStatus !== "success") return;
    const model = turnModelRef.current ?? modelId;
    if (!model) return;
    const stamp = `${lastTurnId}:${lastTurnStatus}`;
    if (healthTurnRef.current === stamp) return;
    healthTurnRef.current = stamp;
    const key = `${agent}:${model}`;
    const current = usePreferencesStore.getState().modelHealth[key];
    const next = nextModelHealth(current, !harnessError, Date.now());
    if (next) void setModelHealth(key, next);
    else if (current) void setModelHealth(key, null);
  }, [
    lastTurnId,
    lastTurnStatus,
    modelId,
    agent,
    state.lastStopError,
    state.rpcError,
  ]);
  useEffect(() => {
    if (state.isStreaming) {
      checkStreaming.current = true;
      return;
    }
    if (!checkStreaming.current || !lastTurnId) return;
    if (lastTurnStatus === "running" || lastTurnStatus === null) return;
    checkStreaming.current = false;
    if (!postTurnCheck || !cwd || livePolicy === "plan") return;
    if (checkBusy.current || checkTurnRef.current === lastTurnId) return;
    if (queue.items.length > 0 || lastTurnStatus !== "success") return;
    const sessionKey = `${agent}:${cwd}:${tabId ?? ""}`;
    const manualAt = manualSendCount(sessionKey);
    checkTurnRef.current = lastTurnId;
    checkBusy.current = true;
    void runTurnCheck(cwd, workspace)
      .then((report) => {
        if (!usePreferencesStore.getState().postTurnCheck) return;
        if (streamingRef.current || queueLengthRef.current > 0) return;
        if (manualSendCount(sessionKey) !== manualAt) return;
        if (!shouldRepair(report, sessionKey)) return;
        markRepaired(sessionKey);
        queue.add(repairPrompt(report), "queue", []);
      })
      .catch(() => {})
      .finally(() => {
        checkBusy.current = false;
      });
  }, [
    state.isStreaming,
    lastTurnId,
    lastTurnStatus,
    postTurnCheck,
    cwd,
    workspace,
    livePolicy,
    queue,
    agent,
    tabId,
  ]);

  // Changed files are grouped by turn in `acpTurnFiles`, keyed by the sequence of
  // the message that opened the turn. The turn card uses its own id, so map by
  // the user message id instead of guessing from sequences.
  const turnFilesByTurnId = useMemo(() => {
    const map = new Map<string, TurnFile[]>();
    for (const turn of acpTurnFiles(state.messages, state.tools)) {
      map.set(`turn:${turn.id}`, turn.files);
    }
    return map;
  }, [state.messages, state.tools]);

  // Live elapsed for the running turn. Re-renders once a second only while an
  // agent is actually working.
  const [turnStartedAt, setTurnStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!state.isStreaming) {
      setTurnStartedAt(null);
      return;
    }
    setTurnStartedAt((current) => current ?? Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.isStreaming]);
  const elapsedForRunning =
    turnStartedAt === null ? null : formatElapsedMs(now - turnStartedAt);

  const minimap = useMemo(
    () =>
      minimapMarkers(
        timeline.map((item) =>
          item.kind === "message"
            ? { tone: item.message.role === "user" ? "user" : "agent" }
            : {
                tone: "tool",
                error:
                  item.kind === "tool"
                    ? item.tool.status === "failed"
                    : item.status === "error",
              },
        ),
      ),
    [timeline],
  );

  const unavailable =
    state.connection === "error" ||
    state.connection === "exited" ||
    state.connection === "stopped";
  const empty = items.length === 0;
  const configMatches =
    state.sessionConfig !== null &&
    state.sessionConfig.agent === agent &&
    state.sessionConfig.cwd === cwd &&
    workspaceScopeKey(state.sessionConfig.workspace) ===
      workspaceScopeKey(workspace);
  const switching = state.connection === "starting" || !configMatches;
  const cwdLabel = cwd ? baseName(cwd) : null;
  const agentLabel =
    state.agentInfo.title ?? state.agentInfo.name ?? defaultLabel;
  const usageCost = formatCost(
    state.usage?.cost?.amount,
    state.usage?.cost?.currency,
  );
  const usageText = state.usage
    ? `${
        state.usage.size > 0
          ? formatTokens(state.usage.used, state.usage.size)
          : `${formatCount(state.usage.used)} tokens`
      }${usageCost ? ` Â· ${usageCost}` : ""}`
    : null;
  const meta = [cwdLabel, usageText].filter(Boolean).join(" Â· ") || null;

  const runStatus: AgentRunStatus =
    state.connection === "stopped"
      ? "stopped"
      : unavailable
        ? "error"
        : switching
          ? "starting"
          : state.sessionState === "requires_action"
            ? "waiting"
            : state.lastStopReason === "error"
              ? "error"
              : state.isStreaming
                ? "working"
                : "ready";

  useEffect(() => {
    if (tabId === undefined) return;
    reportAgentTabStatus({
      tabId,
      agent: defaultLabel,
      status: tabStatusFromRun(runStatus),
      active: active ?? true,
    });
  }, [active, defaultLabel, runStatus, tabId]);

  useEffect(
    () => () => {
      if (tabId !== undefined) forgetAgentTab(tabId);
    },
    [tabId],
  );

  // Find in thread. The query matches against the plain text already in the
  // store, and the focused hit is scrolled into view by id, so no Markdown
  // re-parse is needed to search.
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findActive, setFindActive] = useState(-1);
  const searchDocs = useMemo(
    () => [
      ...state.messages.map((message) => ({
        id: message.id,
        text: message.text,
      })),
      ...state.tools.flatMap((tool) =>
        tool.content.flatMap((content, index) =>
          content.type === "content" && typeof content.content.text === "string"
            ? [{ id: `${tool.id}:${index}`, text: content.content.text }]
            : [],
        ),
      ),
    ],
    [state.messages, state.tools],
  );
  const findHits = useMemo(
    () => findMatches(searchDocs, findQuery),
    [searchDocs, findQuery],
  );
  const activeHit = findActive >= 0 ? findHits[findActive] : null;
  useEffect(() => {
    setFindActive(findHits.length > 0 ? 0 : -1);
  }, [findHits.length]);

  // Ring the row that owns the focused match, so stepping through hits is
  // visible even when the match is deep inside a long message.
  useEffect(() => {
    if (!activeHit) return;
    const row = document.querySelector(
      `[data-thread-item="${CSS.escape(activeHit.id)}"]`,
    );
    row?.setAttribute("data-thread-hit", "active");
    return () => row?.removeAttribute("data-thread-hit");
  }, [activeHit]);

  // Only the focused panel claims the shortcut, so several open threads do not
  // race to open their own find bar.
  useGlobalShortcuts(
    {
      "agent.find": () => {
        setFindOpen(true);
        setFindActive(-1);
      },
    },
    { isDisabled: () => !active },
  );

  useEffect(() => {
    if (tabId === undefined) return;
    reportAgentTabTitle(tabId, state.sessionTitle);
  }, [state.sessionTitle, tabId]);

  let subtitle = state.sessionTitle ?? agentLabel;
  let subtitleTone: AgentSubtitleTone = "default";
  if (switching) {
    subtitle = `Starting ${defaultLabel}`;
  } else if (state.sessionState === "requires_action") {
    subtitle = "Waiting for your input";
    subtitleTone = "primary";
  } else if (state.isStreaming) {
    subtitle = state.sessionTitle ?? "Working";
  } else if (state.notice) {
    subtitle =
      state.notice.severity && state.notice.severity !== "info"
        ? `${state.notice.severity}: ${state.notice.text}`
        : state.notice.text;
    subtitleTone =
      state.notice.kind === "auth"
        ? "primary"
        : state.notice.severity === "error"
          ? "destructive"
          : state.notice.severity === "warning"
            ? "warning"
            : "default";
  } else if (state.lastStopReason === "error" && state.lastStopError) {
    subtitle = state.lastStopError;
    subtitleTone = "destructive";
  } else if (!state.sessionTitle && state.connection === "ready") {
    subtitle = "Ready";
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <AgentHeader
        mark={<AgentMark agent={agent} size={14} />}
        label={defaultLabel}
        picker={
          <AgentPicker
            workspace={workspace}
            cwd={cwd}
            tabs={tabs}
            agent={agent}
            profileId={profileId}
            modelId={modelId}
            onOpenAgent={onOpenAgent}
            onActivateTab={onActivateTab}
            onSwitchProfile={onSwitchProfile}
            emphasis="agent"
            side="bottom"
            align="start"
          />
        }
        status={runStatus}
        subtitle={subtitle}
        subtitleTone={subtitleTone}
        meta={meta}
        actions={
          <>
            <AgentIconButton
              label="Find in thread"
              onClick={() => {
                setFindOpen(true);
                setFindActive(-1);
              }}
            >
              <HugeiconsIcon icon={Search01Icon} size={15} />
            </AgentIconButton>
            <AgentIconButton
              label={
                layoutMode === "focus"
                  ? "Dock agent on the right"
                  : "Full screen agent"
              }
              onClick={onToggleLayout}
            >
              <HugeiconsIcon
                icon={
                  layoutMode === "focus" ? PanelRightIcon : MaximizeScreenIcon
                }
                size={15}
              />
            </AgentIconButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <AgentIconButton label="Agent session menu">
                  <HugeiconsIcon icon={MoreHorizontalIcon} size={15} />
                </AgentIconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onSelect={() => runAcpAction(client, client.newSession())}
                >
                  <HugeiconsIcon icon={Add01Icon} />
                  New session
                </DropdownMenuItem>
                {state.capabilities.sessionList ? (
                  <DropdownMenuItem
                    onSelect={() => setSessionSwitcherOpen(true)}
                  >
                    <HugeiconsIcon icon={Clock01Icon} />
                    Switch session
                  </DropdownMenuItem>
                ) : null}
                {state.authMethods.map((method) => (
                  <DropdownMenuItem
                    key={method.methodId}
                    onSelect={() =>
                      runAcpAction(client, client.login(method.methodId))
                    }
                  >
                    Sign in: {method.name}
                  </DropdownMenuItem>
                ))}
                {(state.protocolVersion === 2 ||
                  state.capabilities.authLogout) &&
                state.authMethods.length > 0 ? (
                  <DropdownMenuItem
                    onSelect={() => runAcpAction(client, client.logout())}
                  >
                    Sign out
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onSelect={() => setExtraFoldersOpen(true)}>
                  Extra folders
                  {extraFolderCount > 0 ? ` (${extraFolderCount})` : ""}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => runAcpAction(client, client.restart())}
                >
                  <HugeiconsIcon icon={RefreshIcon} />
                  Restart
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => runAcpAction(client, client.stop())}
                >
                  <HugeiconsIcon icon={PowerIcon} />
                  Stop
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {findOpen ? (
        <AgentFindBar
          query={findQuery}
          onQuery={setFindQuery}
          total={findHits.length}
          active={findActive}
          onStep={(direction) => {
            const next = stepMatch(findActive, findHits.length, direction);
            setFindActive(next);
            const hit = next >= 0 ? findHits[next] : null;
            if (!hit) return;
            document
              .querySelector(`[data-thread-item="${CSS.escape(hit.id)}"]`)
              ?.scrollIntoView({ block: "center", behavior: "smooth" });
          }}
          onClose={() => {
            setFindOpen(false);
            setFindQuery("");
            setFindActive(-1);
          }}
        />
      ) : null}

      <AgentConversation
        busy={state.isStreaming}
        minimap={(controls) => (
          <AgentTimelineMinimap
            markers={minimap}
            onJump={controls.jumpToFraction}
          />
        )}
      >
        {switching ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-[11px] text-muted-foreground">
            <HugeiconsIcon
              icon={Loading03Icon}
              size={14}
              className="animate-spin"
            />
            Starting {defaultLabel}
          </div>
        ) : unavailable ? (
          <AgentEmptyState
            mark={<AgentMark agent={agent} size={24} />}
            title={
              state.connection === "stopped"
                ? `${defaultLabel} stopped`
                : `${defaultLabel} is unavailable`
            }
            hint={
              state.connection === "stopped"
                ? "You stopped the agent process."
                : (state.processError ?? "The agent process has exited.")
            }
          >
            <button
              type="button"
              onClick={() => runAcpAction(client, client.restart())}
              className="mt-3 rounded-md border border-border px-3 py-1.5 text-[11px] transition-colors hover:bg-foreground/[0.05]"
            >
              {state.connection === "stopped"
                ? `Start ${defaultLabel}`
                : "Try again"}
            </button>
          </AgentEmptyState>
        ) : empty ? (
          <AgentEmptyState
            mark={<AgentMark agent={agent} size={30} />}
            title={`Ask ${defaultLabel} to work on something`}
            hint="Mention files with @ and press Enter to send."
          />
        ) : (
          <div className="space-y-5">
            {turns.map((turn, turnIndex) => {
              const files = turnFilesByTurnId.get(turn.id) ?? [];
              const turnUsage = turnUsageById[turn.id];
              const isLastTurn = turnIndex === turns.length - 1;
              const queued = isLastTurn ? queue.items : [];
              const statuses = [...turn.activity, ...turn.exposed].flatMap(
                (item) =>
                  item.kind === "tool"
                    ? [normalizeToolStatus(item.tool.status)]
                    : item.kind === "tool-run"
                      ? [item.status]
                      : [],
              );
              const status =
                turn.answer === null && state.isStreaming
                  ? "running"
                  : turnStatus(statuses);
              const answerStreaming =
                state.isStreaming &&
                turn.answer !== null &&
                turn.answer.id ===
                  state.messages[state.messages.length - 1]?.id;

              return (
                <div key={turn.id} className="space-y-3">
                  {turn.user ? (
                    <div data-thread-item={turn.user.id}>
                      <Message
                        message={turn.user}
                        canEdit={
                          isLastTurn &&
                          !state.isStreaming &&
                          turn.answer === null
                        }
                        onEdit={(text, blocks) =>
                          setEditIntent({ id: Date.now(), text, blocks })
                        }
                      />
                    </div>
                  ) : null}
                  <AgentTurnCard
                    status={status}
                    summary={turnSummary(turn)}
                    elapsed={status === "running" ? elapsedForRunning : null}
                    runningStep={
                      status === "running"
                        ? turnRunningStep(
                            turn,
                            (tool) =>
                              tool.title || tool.name || tool.kind || null,
                          )
                        : null
                    }
                    answer={
                      turn.answer ? (
                        <Message
                          message={turn.answer}
                          streaming={answerStreaming}
                        />
                      ) : null
                    }
                    activity={turn.activity.map((item) => (
                      <TimelineRow
                        key={itemKey(item)}
                        item={item}
                        cwd={cwd}
                        onOpenPath={onOpenFile}
                      />
                    ))}
                    exposed={
                      turn.exposed.length > 0 ? (
                        <div className="space-y-1">
                          {turn.exposed.map((item) => (
                            <TimelineRow
                              key={itemKey(item)}
                              item={item}
                              cwd={cwd}
                              onOpenPath={onOpenFile}
                            />
                          ))}
                        </div>
                      ) : null
                    }
                    queued={
                      queued.length > 0 ? (
                        <div className="space-y-1">
                          {queued.map((item) => {
                            const split = splitAttachedContext(item.text);
                            return (
                              <div
                                key={item.id}
                                className="rounded-lg border border-dashed border-border/60 bg-foreground/[0.02] px-2 py-1 text-[12px] leading-relaxed"
                              >
                                <span className="mr-1.5 align-middle text-[9.5px] font-medium uppercase tracking-wide text-muted-foreground/60">
                                  Queued
                                </span>
                                <span className="whitespace-pre-wrap text-foreground/75">
                                  {split.text}
                                </span>
                                {split.blocks.length > 0 ? (
                                  <span className="ml-1.5 text-[11px] text-muted-foreground/60">
                                    +{split.blocks.length} attached
                                  </span>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null
                    }
                    footer={
                      files.length > 0 || turnUsage ? (
                        <div className="flex items-end gap-2">
                          <div className="min-w-0 flex-1">
                            {files.length > 0 ? (
                              <AgentChangedFilesCard
                                files={files}
                                onOpenDiff={onOpenDiff}
                              />
                            ) : null}
                          </div>
                          {turnUsage ? (
                            <span
                              className="mb-1 shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/80"
                              title="This turn's context growth, and cost when the harness reports it"
                            >
                              {[
                                turnUsage.tokens > 0
                                  ? `+${formatCount(turnUsage.tokens)} tokens`
                                  : null,
                                turnUsage.cost
                                  ? formatCost(
                                      turnUsage.cost,
                                      turnUsage.currency,
                                    )
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          ) : null}
                          {runAvailable && onRunProject ? (
                            <button
                              type="button"
                              onClick={onRunProject}
                              className="mb-1 shrink-0 rounded border border-border/60 px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              Run
                            </button>
                          ) : null}
                        </div>
                      ) : null
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </AgentConversation>

      {state.rpcError ? (
        <AgentError
          message={state.rpcError}
          onDismiss={() => client.setLocal({ rpcError: null })}
        />
      ) : null}
      <ElicitationPrompt />
      <ApprovalBar />
      <PlanList />
      {isHeld(currentHold) && currentHold ? (
        <div className="mx-4 mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-medium text-amber-600 dark:text-amber-400">
              This account hit its limit. Held until{" "}
              {holdLabel(currentHold.until)}.
            </span>
            <span className="flex-1" />
            {profiles
              .filter(
                (profile) =>
                  profile.enabled &&
                  profile.agent === agent &&
                  profile.id !== profileId &&
                  !isHeld(accountHolds[profile.id]),
              )
              .map((profile) => (
                <Button
                  key={profile.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[10.5px]"
                  onClick={() =>
                    useContinueIntentStore.getState().stage({
                      agent,
                      cwd,
                      workspace,
                      profileId: profile.id,
                      title: `Continue on ${profile.label}`,
                      prompt: continuePrompt(profile.label, state.messages),
                    })
                  }
                >
                  Continue on {profile.label}
                </Button>
              ))}
          </div>
          <p className="mt-1 line-clamp-2 text-[10px] text-muted-foreground">
            {currentHold.reason}
          </p>
        </div>
      ) : null}
      <AcpComposer
        agent={agent}
        root={cwd}
        workspace={workspace}
        initialPrompt={initialPrompt}
        onFanout={onFanout}
        profileId={profileId}
        models={sessionModels}
        modelId={modelId}
        onSelectModel={selectModel}
        tabs={tabs}
        onOpenAgent={onOpenAgent}
        onActivateTab={onActivateTab}
        onSpawnAgent={onSpawnAgent}
        tabId={tabId}
        openRequest={active ? pickerRequest : 0}
        queue={queue}
        editIntent={editIntent}
        onEditConsumed={() => setEditIntent(null)}
        onAskAside={
          onAskAside
            ? (question) =>
                onAskAside(question, mainThreadContext(state.messages))
            : undefined
        }
      />
      <SessionSwitcherDialog
        open={sessionSwitcherOpen}
        onOpenChange={setSessionSwitcherOpen}
      />
      <ExtraFoldersDialog
        open={extraFoldersOpen}
        onOpenChange={setExtraFoldersOpen}
      />
    </div>
  );
}

/**
 * Each panel owns one session, keyed by agent + cwd + workspace, so multiple
 * agent tabs can run concurrently. The provider supplies the store; the body
 * is a plain consumer.
 */
export function AcpPanel(props: Props) {
  const installed = usePreferencesStore((state) => state.installedAcpAgents);
  const profiles = usePreferencesStore((state) => state.agentProfiles);
  const profileDefaults = usePreferencesStore(
    (state) => state.agentDefaultProfile,
  );
  const providerKeys = usePreferencesStore((state) => state.providerKeys);
  const providerEnv = usePreferencesStore((state) => state.providerEnv);
  const globalEnv = usePreferencesStore((state) => state.globalEnv);
  // biome-ignore lint/correctness/useExhaustiveDependencies: providerEnv/providerKeys are read through the store inside agentSessionConfig
  const config = useMemo<AcpSessionConfig>(
    () =>
      agentSessionConfig({
        agent: props.agent,
        cwd: props.cwd,
        workspace: props.workspace,
        initialModel: props.initialModel ?? null,
        profileId: props.profileId ?? null,
        installed,
        profiles,
        defaults: profileDefaults,
        variant: props.variant ?? null,
        spawnDepth: props.spawnDepth ?? 0,
      }),
    [
      installed,
      profileDefaults,
      profiles,
      globalEnv,
      providerEnv,
      providerKeys,
      props.agent,
      props.cwd,
      props.initialModel,
      props.profileId,
      props.spawnDepth,
      props.variant,
      props.workspace,
    ],
  );
  return (
    <AcpSessionProvider config={config}>
      <AcpPanelBody {...props} />
    </AcpSessionProvider>
  );
}
