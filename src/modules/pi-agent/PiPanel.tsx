import {
  Add01Icon,
  AttachmentIcon,
  Clock01Icon,
  FileEditIcon,
  Loading03Icon,
  MaximizeScreenIcon,
  MoreHorizontalIcon,
  PanelRightIcon,
  PowerIcon,
  RefreshIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { clipboardImageFiles } from "@/modules/agent-panel/lib/clipboardImages";
import {
  recordPrompt,
  recallPrompt,
} from "@/modules/agent-ui/lib/promptHistory";
import { redactSecrets } from "@/modules/agent-ui/lib/secrets";
import { detectAtToken } from "@/modules/agent-ui/lib/tokens";
import { groupToolRuns } from "@/modules/agent-ui/lib/groupToolRuns";
import { AgentToolGroup } from "@/modules/agent-ui/ToolGroup";
import { AgentTimelineMinimap } from "@/modules/agent-ui/TimelineMinimap";
import { minimapMarkers } from "@/modules/agent-ui/lib/minimap";
import { playCompletionSound } from "@/modules/agent-ui/lib/sounds";
import {
  forgetAgentTab,
  reportAgentTabStatus,
  reportAgentTabTitle,
  tabStatusFromRun,
} from "@/modules/agent-panel/lib/agentTabStatus";
import {
  defaultProfileFor,
  profileEnvWire,
} from "@/modules/agent-panel/lib/profile";
import {
  acquireProfile,
  releaseProfile,
} from "@/modules/agent-panel/lib/profileLock";
import { AgentProfileChip } from "@/modules/agent-panel/AgentProfileChip";
import { agentLabel } from "@/modules/agent-panel/lib/installedAgents";
import { usePreferencesStore } from "@/modules/settings/preferences";
import type { AgentId, AgentPanelMode } from "@/modules/settings/store";
import type { AgentTab } from "@/modules/tabs/lib/useTabs";
import { AgentPicker } from "@/modules/agent-panel/AgentPicker";
import {
  formatContextUsage,
  formatCost,
} from "@/modules/agent-panel/lib/usage";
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
import { AgentCard, AgentError } from "@/modules/agent-ui/Card";
import { AgentConversation } from "@/modules/agent-ui/Conversation";
import { AgentEmptyState } from "@/modules/agent-ui/EmptyState";
import {
  AgentHeader,
  AgentIconButton,
  type AgentRunStatus,
  type AgentSubtitleTone,
} from "@/modules/agent-ui/Header";
import {
  AgentAssistantMessage,
  AgentUserMessage,
} from "@/modules/agent-ui/Messages";
import { AgentThinking } from "@/modules/agent-ui/Thinking";
import { AgentToolRow, type AgentToolStatus } from "@/modules/agent-ui/ToolRow";
import {
  baseName,
  displayPath,
  resolveToolPath,
} from "@/modules/agent-ui/lib/path";
import {
  type CommandPaletteFileHit,
  useWorkspaceFileSearch,
} from "@/modules/command-palette/useWorkspaceFileSearch";
import { PiLogoIcon } from "@/modules/pi-agent/PiLogoIcon";
import { messageText } from "@/modules/pi-agent/rpcState";
import {
  abortPi,
  abortPiRetry,
  clonePiSession,
  compactPiSession,
  ensurePiStarted,
  exportPiSession,
  followUpPi,
  forkPiSession,
  listPiSessions,
  loadPiForkMessages,
  newPiSession,
  promptPi,
  respondToPiExtension,
  restartPi,
  setPiAutoCompaction,
  setPiAutoRetry,
  setPiFollowUpMode,
  setPiModel,
  setPiSessionName,
  setPiSteeringMode,
  setPiThinkingLevel,
  steerPi,
  stopPi,
  switchPiSession,
  usePiStore,
} from "@/modules/pi-agent/store";
import type {
  PiExtensionRequest,
  PiExtensionWidget,
  PiImageAttachment,
  PiMessage,
  PiSessionEntry,
  PiToolActivity,
} from "@/modules/pi-agent/types";
import { usePreviewAnnotateDraftStore } from "@/modules/preview-annotate";
import type { WorkspaceEnv } from "@/modules/workspace";

type Props = {
  cwd: string | null;
  workspace: WorkspaceEnv;
  onOpenFile?: (path: string, line?: number) => void;
  tabId?: number;
  active?: boolean;
  profileId?: string | null;
  /** Replace this tab with another Pi account. */
  onSwitchProfile?: (profileId: string) => void;
  /** Open sessions, so the spawn picker can focus them. */
  tabs: readonly AgentTab[];
  onOpenAgent: (
    agent: AgentId,
    profileId: string | null,
    modelId?: string | null,
  ) => void;
  onActivateTab: (id: number) => void;
  /** Hand the prompt to another harness in a fresh thread. */
  onSpawnAgent?: (
    agent: AgentId,
    profileId: string | null,
    modelId: string | null,
    prompt: string,
  ) => void;
  /** Full-workspace surface (focus) or the compact right dock. */
  layoutMode: AgentPanelMode;
  onToggleLayout: () => void;
};

function runPiAction(action: Promise<unknown>) {
  void action.catch((error) => {
    usePiStore.setState({ rpcError: String(error) });
  });
}

const PI_TOOL_STATUS: Record<PiToolActivity["status"], AgentToolStatus> = {
  running: "running",
  done: "success",
  error: "error",
};

function toolArg(tool: PiToolActivity, key: string): unknown {
  if (!tool.args || typeof tool.args !== "object") return undefined;
  return (tool.args as Record<string, unknown>)[key];
}

function toolPath(
  tool: PiToolActivity,
): { path: string; line?: number } | null {
  for (const key of ["path", "file_path", "filePath", "file"]) {
    const value = toolArg(tool, key);
    if (typeof value === "string" && value) {
      const rawLine = toolArg(tool, "line") ?? toolArg(tool, "line_number");
      const line = typeof rawLine === "number" ? rawLine : undefined;
      return { path: value, line };
    }
  }
  return null;
}

function toolKind(name: string): string {
  const value = name.toLowerCase();
  if (value.includes("read")) return "read";
  if (
    value.includes("edit") ||
    value.includes("write") ||
    value.includes("patch")
  ) {
    return "edit";
  }
  if (value.includes("delete") || value.includes("remove")) return "delete";
  if (value.includes("move") || value.includes("rename")) return "move";
  if (
    value.includes("grep") ||
    value.includes("search") ||
    value.includes("find") ||
    value.includes("glob")
  ) {
    return "search";
  }
  if (
    value.includes("bash") ||
    value.includes("shell") ||
    value.includes("exec") ||
    value.includes("command")
  ) {
    return "execute";
  }
  if (
    value.includes("fetch") ||
    value.includes("web") ||
    value.includes("http")
  ) {
    return "fetch";
  }
  if (value.includes("todo") || value.includes("task")) return "task";
  return "other";
}

function ToolRow({
  tool,
  cwd,
  onOpenPath,
}: {
  tool: PiToolActivity;
  cwd: string | null;
  onOpenPath?: (path: string, line?: number) => void;
}) {
  const command = toolArg(tool, "command");
  const url = toolArg(tool, "url");
  const file = toolPath(tool);
  const subtitle =
    typeof command === "string" && command
      ? command
      : typeof url === "string" && url
        ? url
        : null;

  return (
    <AgentToolRow
      title={tool.name}
      subtitle={subtitle}
      kind={toolKind(tool.name)}
      status={PI_TOOL_STATUS[tool.status]}
      meta={file ? displayPath(file.path, cwd) : null}
      detail={
        tool.output || subtitle ? (
          <pre className="select-text max-h-48 overflow-auto px-2.5 py-2 font-mono text-[10px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
            {tool.output || subtitle}
          </pre>
        ) : undefined
      }
      path={file ? resolveToolPath(file.path, cwd) : null}
      line={file?.line}
      onOpenPath={onOpenPath}
    />
  );
}

function Message({
  message,
  streaming,
  onFork,
}: {
  message: PiMessage;
  streaming?: boolean;
  onFork?: (message: PiMessage) => void;
}) {
  const text = messageText(message);
  const thinking = messageText(message, "thinking");
  if (!text && !thinking) return null;
  if (message.role === "user") {
    return (
      <div className="group/user relative">
        <AgentUserMessage text={text} legacy />
        {onFork ? (
          <button
            type="button"
            onClick={() => onFork(message)}
            title="Fork from this message"
            className="absolute -top-2 right-1 rounded-md border border-border/50 bg-popover/95 px-1.5 py-1 text-[9px] text-muted-foreground opacity-0 shadow-sm backdrop-blur transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/user:opacity-100"
          >
            Fork
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {thinking ? (
        <AgentThinking text={thinking} streaming={streaming && !text} />
      ) : null}
      {text ? (
        <AgentAssistantMessage text={text} streaming={streaming} legacy />
      ) : null}
    </div>
  );
}

function ExtensionPrompt({ request }: { request: PiExtensionRequest }) {
  const [value, setValue] = useState(request.prefill ?? "");
  const cancel = () =>
    runPiAction(respondToPiExtension(request, { cancelled: true }));
  return (
    <AgentCard
      eyebrow="Input required"
      tone="primary"
      title={request.title ?? "Pi needs input"}
      description={request.message}
    >
      {request.method === "select" ? (
        <div className="mt-2 grid gap-1">
          {request.options?.map((option) => (
            <button
              type="button"
              key={option}
              className="rounded-md bg-foreground/[0.05] px-2.5 py-2 text-left text-[11px] hover:bg-foreground/[0.09]"
              onClick={() =>
                runPiAction(respondToPiExtension(request, { value: option }))
              }
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
      {request.method === "input" || request.method === "editor" ? (
        <textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={request.placeholder}
          rows={request.method === "editor" ? 5 : 2}
          className="mt-2 w-full resize-none rounded-lg border border-border bg-background px-2.5 py-2 text-[11px] outline-none focus:border-ring"
        />
      ) : null}
      <div className="mt-3 flex justify-end gap-1.5">
        <button
          type="button"
          onClick={cancel}
          className="rounded-md px-2.5 py-1.5 text-[11px] text-muted-foreground hover:bg-foreground/[0.05]"
        >
          Cancel
        </button>
        {request.method === "confirm" ? (
          <>
            <button
              type="button"
              onClick={() =>
                runPiAction(respondToPiExtension(request, { confirmed: false }))
              }
              className="rounded-md bg-foreground/[0.05] px-2.5 py-1.5 text-[11px]"
            >
              No
            </button>
            <button
              type="button"
              onClick={() =>
                runPiAction(respondToPiExtension(request, { confirmed: true }))
              }
              className="rounded-md bg-primary px-2.5 py-1.5 text-[11px] text-primary-foreground"
            >
              Yes
            </button>
          </>
        ) : null}
        {request.method === "input" || request.method === "editor" ? (
          <button
            type="button"
            onClick={() =>
              runPiAction(respondToPiExtension(request, { value }))
            }
            className="rounded-md bg-primary px-2.5 py-1.5 text-[11px] text-primary-foreground"
          >
            Submit
          </button>
        ) : null}
      </div>
    </AgentCard>
  );
}

type AtToken = { query: string; start: number };
type DeliveryMode = "steer" | "followUp";

const MAX_IMAGE_ATTACHMENTS = 4;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function readImageAttachment(file: File): Promise<PiImageAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(reader.error ?? new Error("Could not read image"));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const data = result.slice(result.indexOf(",") + 1);
      if (!data) {
        reject(new Error("Could not encode image"));
        return;
      }
      resolve({
        type: "image",
        name: file.name,
        data,
        mimeType: file.type || "image/png",
      });
    };
    reader.readAsDataURL(file);
  });
}

/** Finds the `@mention` token the caret is currently inside, if any. */

function PiComposer({
  root,
  workspace,
  tabs,
  onOpenAgent,
  onActivateTab,
  onSpawnAgent,
}: {
  root: string | null;
  workspace: WorkspaceEnv;
  tabs: readonly AgentTab[];
  onOpenAgent: (
    agent: AgentId,
    profileId: string | null,
    modelId?: string | null,
  ) => void;
  onActivateTab: (id: number) => void;
  onSpawnAgent?: (
    agent: AgentId,
    profileId: string | null,
    modelId: string | null,
    prompt: string,
  ) => void;
}) {
  const connection = usePiStore((state) => state.connection);
  const session = usePiStore((state) => state.session);
  const models = usePiStore((state) => state.models);
  const thinkingLevels = usePiStore((state) => state.thinkingLevels);
  const commands = usePiStore((state) => state.commands);
  const [input, setInput] = useState("");
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [atToken, setAtToken] = useState<AtToken | null>(null);
  const [atHighlight, setAtHighlight] = useState(0);
  const [attachments, setAttachments] = useState<PiImageAttachment[]>([]);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("steer");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const activeModel = session.model;
  const extensionEditorText = usePiStore((state) => state.extensionEditorText);

  // Pick up an annotation draft (preview → agent) staged for Pi.
  useEffect(() => {
    const draft = usePreviewAnnotateDraftStore.getState().consumeFor("pi");
    if (draft) setInput(draft);
  }, []);

  useEffect(() => {
    if (!extensionEditorText) return;
    setInput(extensionEditorText.text);
    usePiStore.setState({ extensionEditorText: null });
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, [extensionEditorText]);

  const slashQuery = /^\/(\S*)$/.exec(input)?.[1];
  const commandSuggestions =
    slashQuery === undefined
      ? []
      : commands
          .filter((c) =>
            c.name.toLowerCase().startsWith(slashQuery.toLowerCase()),
          )
          .slice(0, 8);

  const { results: fileHits } = useWorkspaceFileSearch({
    root,
    query: atToken?.query ?? "",
    enabled: atToken !== null,
    // Pi mentions should suggest from a single character, unlike the
    // command palette's 2-char gate, and a bare `@` lists files so there's
    // always something to pick from.
    minQueryLength: 1,
    listOnEmpty: true,
  });

  const applyCommand = (name: string) => {
    setInput(`/${name} `);
    setHighlightIndex(0);
  };

  /** Replaces the in-progress `@query` token with the picked file's
   * workspace-relative path -- Pi's CLI resolves `@path` mentions itself. */
  const applyMention = (hit: CommandPaletteFileHit | undefined) => {
    if (!atToken || !hit) return;
    const before = input.slice(0, atToken.start);
    const after = input.slice(atToken.start + 1 + atToken.query.length);
    const mention = `@${hit.rel} `;
    setInput(`${before}${mention}${after}`);
    setAtToken(null);
    requestAnimationFrame(() => {
      const pos = before.length + mention.length;
      textareaRef.current?.setSelectionRange(pos, pos);
      textareaRef.current?.focus();
    });
  };

  const submit = async (deliveryOverride?: DeliveryMode) => {
    if (
      (!input.trim() && attachments.length === 0) ||
      connection !== "ready" ||
      sending
    ) {
      return;
    }
    const delivery = deliveryOverride ?? deliveryMode;
    const message = input.trim() || "Analyze the attached image.";
    const redaction = redactSecrets(message);
    const safeMessage = redaction.text;
    const messageAttachments = attachments;
    setInput("");
    setAtToken(null);
    setAttachments([]);
    setSending(true);
    try {
      if (session.isStreaming) {
        if (delivery === "followUp") {
          await followUpPi(safeMessage, messageAttachments);
        } else {
          await steerPi(safeMessage, messageAttachments);
        }
      } else {
        await promptPi(safeMessage, messageAttachments);
      }
      recordPrompt(`pi:${root ?? ""}`, safeMessage);
    } catch (error) {
      setInput(message);
      setAttachments(messageAttachments);
      usePiStore.setState({ rpcError: String(error) });
    } finally {
      setSending(false);
    }
  };

  const addImages = async (files: FileList | readonly File[] | null) => {
    if (!files?.length) return;
    const nextFiles = Array.from(files).filter((file) =>
      file.type.startsWith("image/"),
    );
    if (nextFiles.length !== files.length) {
      usePiStore.setState({
        rpcError: "Only image files can be attached to Pi.",
      });
    }
    const available = MAX_IMAGE_ATTACHMENTS - attachments.length;
    const selected = nextFiles.slice(0, available);
    const currentBytes = attachments.reduce(
      (total, image) => total + Math.ceil((image.data.length * 3) / 4),
      0,
    );
    const accepted: File[] = [];
    let totalBytes = currentBytes;
    for (const file of selected) {
      if (totalBytes + file.size > MAX_IMAGE_BYTES) break;
      accepted.push(file);
      totalBytes += file.size;
    }
    if (accepted.length !== selected.length || nextFiles.length > available) {
      usePiStore.setState({
        rpcError: "Pi accepts up to 4 images with a combined size of 6 MB.",
      });
    }
    try {
      const images = await Promise.all(accepted.map(readImageAttachment));
      setAttachments((current) => [...current, ...images]);
    } catch (error) {
      usePiStore.setState({ rpcError: String(error) });
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  };

  const handleImagePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const images = clipboardImageFiles(event.clipboardData);
    if (images.length === 0) return;
    event.preventDefault();
    void addImages(images);
  };

  // `fileHits` can shrink after an async search resolves without another
  // keystroke resetting `atHighlight` (e.g. after arrowing further down the
  // list), so clamp rather than index straight into a possibly-stale value.
  const safeAtHighlight =
    fileHits.length > 0 ? Math.min(atHighlight, fileHits.length - 1) : 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      session.isStreaming &&
      event.key === "Enter" &&
      event.shiftKey &&
      (event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault();
      void submit("steer");
      return;
    }
    if (
      event.altKey &&
      (event.key === "ArrowUp" || event.key === "ArrowDown") &&
      usePreferencesStore.getState().promptHistoryEnabled
    ) {
      const recalled = recallPrompt(
        `pi:${root ?? ""}`,
        input,
        event.key === "ArrowUp" ? "prev" : "next",
      );
      if (recalled !== null) {
        event.preventDefault();
        setInput(recalled);
        setAtToken(null);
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
        return;
      }
    }
    if (commandSuggestions.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightIndex((i) => (i + 1) % commandSuggestions.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightIndex(
          (i) =>
            (i - 1 + commandSuggestions.length) % commandSuggestions.length,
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
            <span className="min-w-0 max-w-40 shrink-0 truncate text-[10px] text-muted-foreground">
              {hit.rel}
            </span>
          </AgentSuggestionItem>
        ))}
      </AgentSuggestions>
    ) : commandSuggestions.length > 0 ? (
      <AgentSuggestions>
        {commandSuggestions.map((command, index) => (
          <AgentSuggestionItem
            key={command.name}
            active={index === highlightIndex}
            onClick={() => applyCommand(command.name)}
          >
            <span className="font-medium">/{command.name}</span>
            {command.description ? (
              <span className="min-w-0 flex-1 truncate text-[10px] text-muted-foreground">
                {command.description}
              </span>
            ) : null}
          </AgentSuggestionItem>
        ))}
      </AgentSuggestions>
    ) : undefined;

  const attachmentRow =
    attachments.length > 0 ? (
      <AgentAttachmentRow>
        {attachments.map((image) => (
          <AgentAttachmentChip
            key={`${image.name}-${image.data.length}`}
            name={image.name}
            preview={
              <img
                src={`data:${image.mimeType};base64,${image.data}`}
                alt=""
                className="size-4 rounded-sm object-cover"
              />
            }
            onRemove={() =>
              setAttachments((current) =>
                current.filter((candidate) => candidate !== image),
              )
            }
          />
        ))}
      </AgentAttachmentRow>
    ) : undefined;

  return (
    <AgentComposerFrame
      suggestions={suggestions}
      attachments={attachmentRow}
      input={
        <AgentComposerTextarea
          ref={textareaRef}
          value={input}
          onChange={(event) => {
            const value = event.target.value;
            setInput(value);
            setHighlightIndex(0);
            setAtHighlight(0);
            setAtToken(
              detectAtToken(value, event.target.selectionStart ?? value.length),
            );
          }}
          onKeyDown={handleKeyDown}
          onPaste={handleImagePaste}
          placeholder={
            session.isStreaming && deliveryMode === "followUp"
              ? "Queue a follow-up for Pi... (@ to reference a file)"
              : session.isStreaming
                ? "Steer Pi... (@ to reference a file)"
                : "Ask Pi to work on something... (@ to reference a file)"
          }
          disabled={connection !== "ready"}
        />
      }
      toolbar={
        <>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(event) => void addImages(event.target.files)}
          />
          <AgentComposerIconButton
            label="Choose or paste an image"
            disabled={attachments.length >= MAX_IMAGE_ATTACHMENTS}
            onClick={() => imageInputRef.current?.click()}
          >
            <HugeiconsIcon icon={AttachmentIcon} size={14} strokeWidth={1.8} />
          </AgentComposerIconButton>
          {session.isStreaming ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <AgentComposerChip>
                  {deliveryMode === "followUp" ? "Follow-up" : "Steer"}
                </AgentComposerChip>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-44">
                <DropdownMenuItem onSelect={() => setDeliveryMode("steer")}>
                  Steer current turn
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDeliveryMode("followUp")}>
                  Queue follow-up
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <span className="min-w-0 flex-1" />
          {onSpawnAgent ? (
            <AgentPicker
              workspace={workspace}
              cwd={root}
              tabs={tabs}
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
          <Popover open={modelPickerOpen} onOpenChange={setModelPickerOpen}>
            <PopoverTrigger asChild>
              <AgentComposerChip
                disabled={!models.length || session.isStreaming}
                title={activeModel?.name ?? "Select model"}
                className="max-w-32"
              >
                {activeModel?.name ?? "Model"}
              </AgentComposerChip>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              sideOffset={6}
              className="w-64 gap-0 rounded-3xl p-0"
            >
              <Command>
                <CommandInput placeholder="Search models..." />
                <CommandList className="max-h-64">
                  <CommandEmpty className="py-4 text-[12px] text-muted-foreground">
                    No models found.
                  </CommandEmpty>
                  {models.map((model) => (
                    <CommandItem
                      key={`${model.provider}/${model.id}`}
                      value={`${model.name} ${model.provider} ${model.id}`}
                      data-checked={
                        activeModel?.provider === model.provider &&
                        activeModel?.id === model.id
                      }
                      onSelect={() => {
                        runPiAction(setPiModel(model.provider, model.id));
                        setModelPickerOpen(false);
                      }}
                      className="text-[12px]"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {model.name}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {model.provider}
                      </span>
                    </CommandItem>
                  ))}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <AgentComposerChip
                disabled={session.isStreaming}
                className="capitalize"
              >
                {session.thinkingLevel}
              </AgentComposerChip>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="end" className="w-40">
              <DropdownMenuLabel>Thinking level</DropdownMenuLabel>
              {thinkingLevels.map((level) => (
                <DropdownMenuItem
                  key={level}
                  onSelect={() => runPiAction(setPiThinkingLevel(level))}
                >
                  <span className="capitalize">{level}</span>
                  {session.thinkingLevel === level ? (
                    <HugeiconsIcon icon={Tick02Icon} className="ml-auto" />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
      send={
        <AgentComposerSendButton
          streaming={session.isStreaming}
          disabled={
            connection !== "ready" ||
            (!session.isStreaming &&
              ((!input.trim() && attachments.length === 0) || sending))
          }
          onClick={() =>
            session.isStreaming ? runPiAction(abortPi()) : void submit()
          }
        />
      }
    />
  );
}

function formatSessionTimestamp(timestamp: string | null): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function ExtensionWidgets({
  widgets,
  placement,
}: {
  widgets: PiExtensionWidget[];
  placement: PiExtensionWidget["placement"];
}) {
  const visible = widgets.filter((widget) => widget.placement === placement);
  if (visible.length === 0) return null;
  return (
    <div className="mx-2 mb-2 grid gap-1.5">
      {visible.map((widget) => (
        <div
          key={widget.key}
          className="rounded-lg border border-border/60 bg-foreground/[0.025] px-2.5 py-2 font-mono text-[10px] leading-relaxed whitespace-pre-wrap text-muted-foreground"
        >
          {widget.lines.join("\n")}
        </div>
      ))}
    </div>
  );
}

function PiForkDialog({
  open,
  onOpenChange,
  maxUserIndex,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fork list is truncated to this user-message index (message-level fork). */
  maxUserIndex: number | null;
}) {
  const messages = usePiStore((state) => state.forkMessages);

  useEffect(() => {
    if (open) runPiAction(loadPiForkMessages());
  }, [open]);

  const entries =
    maxUserIndex === null ? messages : messages.slice(0, maxUserIndex + 1);

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Fork Pi session"
      description="Start a new session from a previous user message."
      className="top-1/2 w-[min(480px,calc(100vw-32px))] -translate-y-1/2"
    >
      <div className="max-h-[360px] overflow-y-auto p-1">
        {entries.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-muted-foreground">
            No messages available to fork from.
          </p>
        ) : (
          entries.map((message) => (
            <button
              key={message.entryId}
              type="button"
              onClick={() => {
                runPiAction(forkPiSession(message.entryId));
                onOpenChange(false);
              }}
              className="block w-full rounded-lg px-3 py-2 text-left text-[12px] leading-relaxed hover:bg-accent"
            >
              {message.text}
            </button>
          ))
        )}
      </div>
    </CommandDialog>
  );
}

function RenameSessionDialog({
  open,
  onOpenChange,
  initialName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName: string | undefined;
}) {
  const [name, setName] = useState(initialName ?? "");

  useEffect(() => {
    if (open) setName(initialName ?? "");
  }, [initialName, open]);

  const submit = () => {
    if (!name.trim()) return;
    runPiAction(setPiSessionName(name));
    onOpenChange(false);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Rename Pi session"
      description="Choose a name for this Pi session."
      className="top-1/2 w-[min(420px,calc(100vw-32px))] -translate-y-1/2"
    >
      <form
        className="flex gap-2 p-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Session name"
          className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-2 text-[12px] outline-none focus:border-ring"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="rounded-lg bg-primary px-3 text-[12px] text-primary-foreground disabled:opacity-50"
        >
          Save
        </button>
      </form>
    </CommandDialog>
  );
}

function PiSessionSwitcher({
  open,
  onOpenChange,
  currentSessionFile,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentSessionFile: string | undefined;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<PiSessionEntry[]>([]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    listPiSessions()
      .then(setSessions)
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Switch Pi session"
      description="Search and resume a past Pi session for this workspace."
      className="top-1/2 w-[min(480px,calc(100vw-32px))] -translate-y-1/2"
    >
      <Command>
        <CommandInput placeholder="Search sessions..." />
        <CommandList className="max-h-[360px]">
          {loading ? (
            <CommandItem
              value="status:loading"
              disabled
              className="text-[12.5px]"
            >
              Loading sessions...
            </CommandItem>
          ) : error ? (
            <CommandItem
              value="status:error"
              disabled
              className="text-[12.5px]"
            >
              <span className="text-destructive">{error}</span>
            </CommandItem>
          ) : sessions.length === 0 ? (
            <CommandEmpty className="py-6 text-center text-[12.5px] text-muted-foreground">
              No past sessions for this workspace.
            </CommandEmpty>
          ) : (
            sessions.map((entry) => (
              <CommandItem
                key={entry.path}
                value={`${entry.name ?? ""} ${entry.path}`}
                data-checked={entry.path === currentSessionFile}
                onSelect={() => {
                  runPiAction(switchPiSession(entry.path));
                  onOpenChange(false);
                }}
                className="text-[12.5px]"
              >
                <HugeiconsIcon
                  icon={Clock01Icon}
                  size={14}
                  strokeWidth={1.8}
                  className="text-muted-foreground"
                />
                <span className="min-w-0 flex-1 truncate">
                  {entry.name ?? "Untitled session"}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {formatSessionTimestamp(entry.timestamp)}
                </span>
              </CommandItem>
            ))
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

function formatSessionCost(cost: number | undefined): string | null {
  return formatCost(cost);
}

export function PiPanel({
  cwd,
  workspace,
  onOpenFile,
  tabId,
  active,
  profileId,
  onSwitchProfile,
  tabs,
  onOpenAgent,
  onActivateTab,
  onSpawnAgent,
  layoutMode,
  onToggleLayout,
}: Props) {
  const state = usePiStore();
  const profiles = usePreferencesStore((s) => s.agentProfiles);
  const profileDefaults = usePreferencesStore((s) => s.agentDefaultProfile);
  const profile = useMemo(() => {
    if (profileId) {
      const found = profiles.find((entry) => entry.id === profileId);
      if (found) return found;
    }
    return defaultProfileFor(profiles, "pi", profileDefaults);
  }, [profileDefaults, profileId, profiles]);
  const profileEnv = useMemo(
    () => (profile ? profileEnvWire(profile) : undefined),
    [profile],
  );
  useEffect(() => {
    if (!profileId) return;
    acquireProfile(profileId);
    return () => releaseProfile(profileId);
  }, [profileId]);
  const wasStreaming = useRef(false);
  const soundsEnabled = usePreferencesStore((s) => s.promptSounds !== "off");
  useEffect(() => {
    if (wasStreaming.current && !state.session.isStreaming) {
      playCompletionSound(soundsEnabled);
    }
    wasStreaming.current = state.session.isStreaming;
  }, [soundsEnabled, state.session.isStreaming]);
  const [sessionSwitcherOpen, setSessionSwitcherOpen] = useState(false);
  const [forkDialogOpen, setForkDialogOpen] = useState(false);
  const [forkMaxUserIndex, setForkMaxUserIndex] = useState<number | null>(null);
  const startRef = useRef(0);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [autoRetryEnabled, setAutoRetryEnabled] = useState(true);
  const shownNotification = useRef<string | null>(null);
  const shownExportPath = useRef<string | null>(null);

  useEffect(() => {
    const gen = ++startRef.current;
    void stopPi().then(() => {
      if (gen !== startRef.current) return;
      void ensurePiStarted(cwd, workspace, profileEnv).catch(() => {});
    });
  }, [cwd, profileEnv, workspace]);

  useEffect(() => {
    const notification = state.extensionNotification;
    if (!notification || shownNotification.current === notification.id) return;
    shownNotification.current = notification.id;
    if (notification.type === "error") {
      toast.error(notification.message);
    } else if (notification.type === "warning") {
      toast.warning(notification.message);
    } else {
      toast(notification.message);
    }
  }, [state.extensionNotification]);

  useEffect(() => {
    const path = state.exportedHtmlPath;
    if (!path || shownExportPath.current === path) return;
    shownExportPath.current = path;
    toast.success("Pi session exported", { description: path });
  }, [state.exportedHtmlPath]);

  const unavailable =
    state.connection === "error" ||
    state.connection === "exited" ||
    state.connection === "stopped";
  const empty = state.messages.length === 0 && state.tools.length === 0;
  const extensionStatus = Object.values(state.extensionStatuses).join(" · ");
  const usageText =
    [
      formatContextUsage(state.stats?.contextUsage),
      formatCost(state.stats?.cost),
    ]
      .filter(Boolean)
      .join(" · ") || null;
  const cwdLabel = cwd ? baseName(cwd) : null;
  const meta = [cwdLabel, usageText].filter(Boolean).join(" · ") || null;

  const runStatus: AgentRunStatus =
    state.connection === "stopped"
      ? "stopped"
      : unavailable
        ? "error"
        : state.connection === "starting"
          ? "starting"
          : state.extensionRequest
            ? "waiting"
            : state.session.isStreaming || state.session.isCompacting
              ? "working"
              : state.connection === "idle"
                ? "idle"
                : "ready";

  useEffect(() => {
    if (tabId === undefined) return;
    reportAgentTabStatus({
      tabId,
      agent: "Pi",
      status: tabStatusFromRun(runStatus),
      active: active ?? true,
    });
  }, [active, runStatus, tabId]);

  useEffect(
    () => () => {
      if (tabId !== undefined) forgetAgentTab(tabId);
    },
    [tabId],
  );

  useEffect(() => {
    if (tabId === undefined) return;
    reportAgentTabTitle(tabId, state.session.sessionName ?? null);
  }, [state.session.sessionName, tabId]);

  let subtitle =
    state.session.sessionName ??
    (state.connection === "ready" ? "Ready" : state.connection);
  let subtitleTone: AgentSubtitleTone = "default";
  if (state.extensionTitle) {
    subtitle = state.extensionTitle;
  } else if (state.extensionRequest) {
    subtitle = "Waiting for your input";
    subtitleTone = "primary";
  } else if (state.session.isCompacting) {
    subtitle = "Compacting context";
  } else if (state.session.isStreaming) {
    subtitle = "Working";
  }

  const items = [...state.messages, ...state.tools].sort(
    (a, b) =>
      (a.sequence ?? Number.MAX_SAFE_INTEGER) -
      (b.sequence ?? Number.MAX_SAFE_INTEGER),
  );

  const timeline = groupToolRuns(
    items.map((item) =>
      "role" in item
        ? {
            kind: "message" as const,
            message: item,
            sequence: item.sequence ?? Number.MAX_SAFE_INTEGER,
          }
        : {
            kind: "tool" as const,
            tool: item,
            sequence: item.sequence ?? Number.MAX_SAFE_INTEGER,
          },
    ),
    (tool) => toolKind(tool.name),
  );

  const openForkAt = (target: PiMessage) => {
    const users = state.messages.filter((message) => message.role === "user");
    const index = users.findIndex(
      (message) =>
        message.sequence === target.sequence &&
        message.timestamp === target.timestamp,
    );
    setForkMaxUserIndex(index >= 0 ? index : null);
    setForkDialogOpen(true);
  };

  const minimap = minimapMarkers(
    timeline.map((item) =>
      item.kind === "message"
        ? { tone: item.message.role === "user" ? "user" : "agent" }
        : {
            tone: "tool",
            error:
              item.kind === "tool"
                ? item.tool.status === "error"
                : item.status === "error",
          },
    ),
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <AgentHeader
        mark={<PiLogoIcon size={14} />}
        label={agentLabel("pi")}
        chips={
          <AgentProfileChip
            agent="pi"
            profileId={profileId}
            onSwitchProfile={onSwitchProfile}
          />
        }
        status={runStatus}
        subtitle={subtitle}
        subtitleTone={subtitleTone}
        meta={meta}
        actions={
          <>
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
            {extensionStatus ? (
              <span
                className="max-w-28 truncate text-[10px] text-muted-foreground"
                title={extensionStatus}
              >
                {extensionStatus}
              </span>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <AgentIconButton label="Pi session menu">
                  <HugeiconsIcon icon={MoreHorizontalIcon} size={15} />
                </AgentIconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {state.stats ? (
                  <DropdownMenuLabel className="text-[10px]">
                    {state.stats.totalMessages ?? 0} msgs
                    {state.stats.toolCalls
                      ? ` · ${state.stats.toolCalls} tools`
                      : ""}
                    {formatSessionCost(state.stats.cost)
                      ? ` · ${formatSessionCost(state.stats.cost)}`
                      : ""}
                  </DropdownMenuLabel>
                ) : null}
                <DropdownMenuItem onSelect={() => runPiAction(newPiSession())}>
                  <HugeiconsIcon icon={Add01Icon} />
                  New session
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!state.session.sessionFile}
                  onSelect={() => setSessionSwitcherOpen(true)}
                >
                  <HugeiconsIcon icon={Clock01Icon} />
                  Switch session
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={state.session.isStreaming}
                  onSelect={() => setRenameDialogOpen(true)}
                >
                  Rename session
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={state.session.isStreaming}
                  onSelect={() => {
                    setForkMaxUserIndex(null);
                    setForkDialogOpen(true);
                  }}
                >
                  Fork from message
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={state.session.isStreaming}
                  onSelect={() => runPiAction(clonePiSession())}
                >
                  Clone current branch
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => runPiAction(exportPiSession())}
                >
                  Export session HTML
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={state.session.isStreaming}
                  onSelect={() => runPiAction(compactPiSession())}
                >
                  Compact context
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={state.session.autoCompactionEnabled}
                  onCheckedChange={(checked) =>
                    runPiAction(setPiAutoCompaction(checked))
                  }
                >
                  Auto-compact
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={autoRetryEnabled}
                  onCheckedChange={(checked) => {
                    setAutoRetryEnabled(checked);
                    runPiAction(setPiAutoRetry(checked));
                  }}
                >
                  Auto-retry
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={state.session.steeringMode === "all"}
                  onCheckedChange={(checked) =>
                    runPiAction(
                      setPiSteeringMode(checked ? "all" : "one-at-a-time"),
                    )
                  }
                >
                  Run all steering messages
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={state.session.followUpMode === "all"}
                  onCheckedChange={(checked) =>
                    runPiAction(
                      setPiFollowUpMode(checked ? "all" : "one-at-a-time"),
                    )
                  }
                >
                  Run all follow-ups
                </DropdownMenuCheckboxItem>
                {state.session.isRetrying ? (
                  <DropdownMenuItem
                    onSelect={() => runPiAction(abortPiRetry())}
                  >
                    Cancel retry
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => runPiAction(restartPi())}>
                  <HugeiconsIcon icon={RefreshIcon} />
                  Restart Pi
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  disabled={
                    state.connection !== "ready" &&
                    state.connection !== "starting"
                  }
                  onSelect={() => runPiAction(stopPi())}
                >
                  <HugeiconsIcon icon={PowerIcon} />
                  Stop Pi
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <PiSessionSwitcher
              open={sessionSwitcherOpen}
              onOpenChange={setSessionSwitcherOpen}
              currentSessionFile={state.session.sessionFile}
            />
            <PiForkDialog
              open={forkDialogOpen}
              onOpenChange={setForkDialogOpen}
              maxUserIndex={forkMaxUserIndex}
            />
            <RenameSessionDialog
              open={renameDialogOpen}
              onOpenChange={setRenameDialogOpen}
              initialName={state.session.sessionName}
            />
          </>
        }
      />

      <AgentConversation
        busy={state.session.isStreaming}
        minimap={(controls) => (
          <AgentTimelineMinimap
            markers={minimap}
            onJump={controls.jumpToFraction}
          />
        )}
      >
        {state.connection === "starting" ? (
          <AgentEmptyState
            mark={
              <HugeiconsIcon
                icon={Loading03Icon}
                size={18}
                className="animate-spin"
              />
            }
            title="Starting Pi"
          />
        ) : unavailable ? (
          <AgentEmptyState
            mark={<PiLogoIcon size={18} />}
            title={
              state.connection === "stopped"
                ? "Pi stopped"
                : "Pi is unavailable"
            }
            hint={
              state.connection === "stopped"
                ? "You stopped the Pi process."
                : (state.processError ?? "The Pi process has exited.")
            }
          >
            <button
              type="button"
              onClick={() => runPiAction(restartPi())}
              className="mt-3 rounded-md border border-border px-3 py-1.5 text-[11px] transition-colors hover:bg-foreground/[0.05]"
            >
              {state.connection === "stopped" ? "Start Pi" : "Try again"}
            </button>
          </AgentEmptyState>
        ) : empty ? (
          <AgentEmptyState
            mark={<PiLogoIcon size={30} />}
            title="Ask Pi to work on something"
            hint="Mention files with @ and press Enter to send."
          />
        ) : (
          <div className="space-y-4">
            {timeline.map((item, index) =>
              item.kind === "message" ? (
                <Message
                  key={`${item.message.role}-${item.message.timestamp ?? item.message.sequence ?? index}`}
                  message={item.message}
                  streaming={
                    state.session.isStreaming && index === timeline.length - 1
                  }
                  onFork={item.message.role === "user" ? openForkAt : undefined}
                />
              ) : item.kind === "tool" ? (
                <ToolRow
                  key={item.tool.id}
                  tool={item.tool}
                  cwd={cwd}
                  onOpenPath={onOpenFile}
                />
              ) : (
                <AgentToolGroup
                  key={item.id}
                  label={item.label}
                  status={item.status}
                  count={item.tools.length}
                >
                  {item.tools.map((tool) => (
                    <ToolRow
                      key={tool.id}
                      tool={tool}
                      cwd={cwd}
                      onOpenPath={onOpenFile}
                    />
                  ))}
                </AgentToolGroup>
              ),
            )}
          </div>
        )}
      </AgentConversation>

      {state.rpcError ? (
        <AgentError
          message={state.rpcError}
          onDismiss={() => usePiStore.setState({ rpcError: null })}
        />
      ) : null}
      {state.extensionRequest ? (
        <ExtensionPrompt request={state.extensionRequest} />
      ) : null}

      <ExtensionWidgets
        widgets={state.extensionWidgets}
        placement="aboveEditor"
      />
      <PiComposer
        root={cwd}
        workspace={workspace}
        tabs={tabs}
        onOpenAgent={onOpenAgent}
        onActivateTab={onActivateTab}
        onSpawnAgent={onSpawnAgent}
      />
      <ExtensionWidgets
        widgets={state.extensionWidgets}
        placement="belowEditor"
      />
    </div>
  );
}
