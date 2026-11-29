import { FileEditIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { type MemoryFile, workspaceMemory } from "@/lib/native";

/**
 * Which agent-memory files this workspace has. Agni does not inject them: each
 * harness reads its own. Showing them makes that visible instead of leaving the
 * user guessing why an agent "forgot" something.
 */
export function AgentMemoryList({ root }: { root: string }) {
  const [files, setFiles] = useState<MemoryFile[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setFiles(null);
    workspaceMemory(root)
      .then((result) => {
        if (alive) setFiles(result);
      })
      .catch(() => {
        if (alive) setFiles([]);
      });
    return () => {
      alive = false;
    };
  }, [root]);

  if (files === null) {
    return (
      <p className="px-2.5 py-2 text-[10.5px] text-muted-foreground">
        Reading memory files
      </p>
    );
  }
  if (files.length === 0) {
    return (
      <p className="px-2.5 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
        No AGNI.md, AGENTS.md, CLAUDE.md, .cursorrules or
        .github/copilot-instructions.md in this workspace. Harness memory is
        read by each agent, never injected by Agni.
      </p>
    );
  }

  return (
    <div className="space-y-0.5 px-1.5 py-1">
      {files.map((file) => (
        <div key={file.path}>
          <button
            type="button"
            onClick={() => setOpen(open === file.path ? null : file.path)}
            aria-expanded={open === file.path}
            className="flex w-full items-center gap-1.5 rounded px-1 py-1 text-left transition-colors hover:bg-foreground/[0.05]"
          >
            <HugeiconsIcon
              icon={FileEditIcon}
              size={11}
              className="shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]">
              {file.path}
            </span>
            <span className="shrink-0 text-[9.5px] tabular-nums text-muted-foreground/70">
              {Math.round(file.bytes / 1024) || 1} KB
              {file.truncated ? " (cut)" : ""}
            </span>
          </button>
          {open === file.path ? (
            <pre className="mb-1 max-h-64 overflow-auto rounded bg-foreground/[0.03] px-2 py-1.5 font-mono text-[10px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
              {file.content}
            </pre>
          ) : null}
        </div>
      ))}
    </div>
  );
}
