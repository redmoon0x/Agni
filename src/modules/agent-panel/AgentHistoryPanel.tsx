import {
  ArrowLeft01Icon,
  Clock01Icon,
  Loading03Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type HarnessSession,
  type HarnessTranscript,
  harnessSessions,
  harnessTranscript,
} from "@/lib/native";
import { cn } from "@/lib/utils";
import { isAcpAgentId } from "@/modules/acp-agent/lib/agent";
import { AgentMemoryList } from "@/modules/agent-panel/AgentMemoryList";
import {
  filterSessions,
  harnessFacets,
  relativeTime,
  resumeSessionId,
  sessionSize,
} from "@/modules/agent-panel/lib/history";
import type { AgentId } from "@/modules/settings/store";

const HARNESS_LABELS: Record<string, string> = {
  pi: "Pi",
  omp: "OMP",
  claude: "Claude Code",
  commandcode: "CommandCode",
  hermes: "Hermes",
};

function label(harness: string): string {
  return HARNESS_LABELS[harness] ?? harness;
}

function baseName(path: string | null): string {
  if (!path) return "";
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}

/**
 * Past sessions every harness already recorded. Read-only: this lists and opens
 * what is on disk, it never writes or copies a transcript.
 */
export function AgentHistoryPanel({
  cwd,
  onClose,
  onResume,
}: {
  cwd: string | null;
  onClose: () => void;
  /** Resume this recorded session in a thread for the same harness. */
  onResume: (agent: AgentId, sessionId: string, cwd: string | null) => void;
}) {
  const [mode, setMode] = useState<"sessions" | "memory">("sessions");
  const [sessions, setSessions] = useState<HarnessSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [harness, setHarness] = useState<string | null>(null);
  const [scopeToFolder, setScopeToFolder] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<HarnessTranscript | null>(null);

  const load = useCallback(() => {
    setError(null);
    harnessSessions()
      .then(setSessions)
      .catch((reason: unknown) => {
        setSessions([]);
        setError(reason instanceof Error ? reason.message : String(reason));
      });
  }, []);

  useEffect(load, [load]);

  const visible = useMemo(() => {
    if (!sessions) return [];
    return filterSessions(sessions, {
      query,
      harness,
      cwd: scopeToFolder ? cwd : null,
    });
  }, [cwd, harness, query, scopeToFolder, sessions]);

  const facets = useMemo(() => harnessFacets(sessions ?? []), [sessions]);

  const open = useCallback((session: HarnessSession) => {
    setOpening(session.id);
    harnessTranscript(session.id)
      .then(setTranscript)
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => setOpening(null));
  }, []);

  if (transcript) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-card">
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 px-2.5">
          <button
            type="button"
            onClick={() => setTranscript(null)}
            aria-label="Back to history"
            className="grid size-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} size={13} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium">
              {transcript.title}
            </p>
            <p className="truncate text-[10px] text-muted-foreground">
              {label(transcript.harness)}
              {transcript.cwd ? ` · ${baseName(transcript.cwd)}` : ""}
              {` · ${transcript.messages.length} messages`}
            </p>
          </div>
          {isAcpAgentId(transcript.harness) ? (
            <button
              type="button"
              onClick={() => {
                onResume(
                  transcript.harness,
                  resumeSessionId(transcript.harness, transcript.id),
                  transcript.cwd,
                );
                setTranscript(null);
                onClose();
              }}
              title="Resume this session in the agent panel"
              className="shrink-0 rounded-md border border-border/60 px-2 py-1 text-[10.5px] transition-colors hover:bg-foreground/[0.05]"
            >
              Resume
            </button>
          ) : null}
        </div>
        {transcript.truncated ? (
          <p className="border-b border-amber-500/20 bg-amber-500/[0.06] px-3 py-1.5 text-[10.5px] text-amber-600 dark:text-amber-400">
            Only the first part of this session was read.
          </p>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
          {transcript.messages.map((message) => (
            <div
              key={`${message.role}-${message.at}-${message.text.slice(0, 24)}`}
              className="mb-3 last:mb-0"
            >
              <div className="mb-0.5 flex items-center gap-1.5 text-[9.5px] uppercase tracking-wider text-muted-foreground/70">
                <span>{message.role}</span>
                {message.at > 0 ? (
                  <span className="tabular-nums">
                    {relativeTime(message.at)}
                  </span>
                ) : null}
              </div>
              {message.reasoning ? (
                <p className="mb-1 line-clamp-2 border-l-2 border-border/50 pl-2 text-[10.5px] italic text-muted-foreground">
                  {message.reasoning}
                </p>
              ) : null}
              {message.text ? (
                <p className="whitespace-pre-wrap break-words text-[12px] leading-relaxed">
                  {message.text}
                </p>
              ) : null}
              {message.tools.map((tool) => (
                <div
                  key={`${tool.id ?? tool.name}-${tool.name}`}
                  className="mt-1 rounded-md border border-border/50 bg-foreground/[0.02] px-2 py-1"
                >
                  <span className="font-mono text-[10.5px] font-medium">
                    {tool.name}
                  </span>
                  {tool.output ? (
                    <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-words font-mono text-[10px] text-muted-foreground">
                      {tool.output}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 px-2.5">
        <span className="grid size-6 place-items-center rounded-md border border-border/50 bg-background/60 text-foreground/80">
          <HugeiconsIcon icon={Clock01Icon} size={13} strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-foreground/90">
            History
          </p>
          <p className="text-[11px] text-muted-foreground">
            {sessions === null
              ? "Reading harness stores"
              : `${sessions.length} recorded`}
          </p>
        </div>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
        >
          Back
        </button>
      </div>

      <div className="shrink-0 space-y-1.5 px-2 pt-2">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setMode("sessions")}
            className={cn(
              "rounded px-1.5 py-0.5 text-[10px] transition-colors",
              mode === "sessions"
                ? "bg-foreground/[0.09] text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Sessions
          </button>
          <button
            type="button"
            onClick={() => setMode("memory")}
            className={cn(
              "rounded px-1.5 py-0.5 text-[10px] transition-colors",
              mode === "memory"
                ? "bg-foreground/[0.09] text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Memory
          </button>
        </div>
        {mode === "sessions" ? (
          <>
            <div className="relative">
              <HugeiconsIcon
                icon={Search01Icon}
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/70"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search past sessions..."
                aria-label="Search past sessions"
                className="w-full rounded-md border border-border/60 bg-background/60 py-1 pl-7 pr-2 text-[11px] outline-none placeholder:text-muted-foreground/60 focus:border-ring/50"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setHarness(null)}
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] transition-colors",
                  harness === null
                    ? "bg-foreground/[0.09] text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All
              </button>
              {facets.map((facet) => (
                <button
                  key={facet.harness}
                  type="button"
                  onClick={() =>
                    setHarness(harness === facet.harness ? null : facet.harness)
                  }
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] transition-colors",
                    harness === facet.harness
                      ? "bg-foreground/[0.09] text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label(facet.harness)}
                  <span className="ml-1 text-muted-foreground/60">
                    {facet.count}
                  </span>
                </button>
              ))}
              {cwd ? (
                <button
                  type="button"
                  onClick={() => setScopeToFolder((value) => !value)}
                  className={cn(
                    "ml-auto rounded px-1.5 py-0.5 text-[10px] transition-colors",
                    scopeToFolder
                      ? "bg-foreground/[0.09] text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title={`Only ${cwd}`}
                >
                  This folder
                </button>
              ) : null}
            </div>
          </>
        ) : cwd ? (
          <AgentMemoryList root={cwd} />
        ) : (
          <p className="px-1 py-2 text-[10.5px] text-muted-foreground">
            Open a folder to see its memory files.
          </p>
        )}
      </div>

      {mode === "sessions" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {error ? (
            <p className="px-1 py-3 text-[11px] text-destructive">{error}</p>
          ) : sessions === null ? (
            <div className="flex items-center justify-center gap-2 py-6 text-[11px] text-muted-foreground">
              <HugeiconsIcon
                icon={Loading03Icon}
                size={12}
                className="animate-spin"
              />
              Reading harness stores
            </div>
          ) : visible.length === 0 ? (
            <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
              {sessions.length === 0
                ? "No harness has recorded a session yet."
                : "Nothing matches this filter."}
            </p>
          ) : (
            <div className="space-y-0.5">
              {visible.map((session) => (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => open(session)}
                  className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-foreground/[0.05]"
                >
                  <span className="w-[52px] shrink-0 truncate text-[9px] uppercase tracking-wider text-muted-foreground/70">
                    {label(session.harness)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11.5px]">
                      {session.title}
                    </span>
                    <span className="block truncate text-[9.5px] text-muted-foreground/70">
                      {baseName(session.cwd)}
                      {session.messageCount > 0
                        ? ` · ${session.messageCount} msgs`
                        : ""}
                      {sessionSize(session.sizeBytes)
                        ? ` · ${sessionSize(session.sizeBytes)}`
                        : ""}
                    </span>
                  </span>
                  {opening === session.id ? (
                    <HugeiconsIcon
                      icon={Loading03Icon}
                      size={11}
                      className="shrink-0 animate-spin text-muted-foreground"
                    />
                  ) : (
                    <span className="shrink-0 tabular-nums text-[9.5px] text-muted-foreground/60">
                      {relativeTime(session.updatedAt)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
