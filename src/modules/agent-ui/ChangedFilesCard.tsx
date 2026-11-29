import {
  ArrowDown01Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { TurnFile } from "@/modules/acp-agent/lib/turnFiles";

/** One unified-diff line, colored by kind. Headers stay quiet. */
function PatchLine({ line }: { line: string }) {
  const tone =
    line.startsWith("+++") || line.startsWith("---")
      ? "text-muted-foreground/60"
      : line.startsWith("@@")
        ? "text-primary/70"
        : line.startsWith("+")
          ? "bg-emerald-500/[0.08] text-emerald-600 dark:text-emerald-400"
          : line.startsWith("-")
            ? "bg-destructive/[0.08] text-destructive"
            : "text-muted-foreground";
  return <div className={cn("whitespace-pre px-1", tone)}>{line || " "}</div>;
}

/** Files changed during one turn, with +/- totals and the patch inline. */
export function AgentChangedFilesCard({
  files,
  onOpenDiff,
}: {
  files: TurnFile[];
  onOpenDiff?: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
  if (files.length === 0) return null;
  const insertions = files.reduce((total, file) => total + file.insertions, 0);
  const deletions = files.reduce((total, file) => total + file.deletions, 0);

  return (
    <div className="border-t border-border/40 pt-1">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left transition-colors hover:bg-foreground/[0.03]"
      >
        <span className="text-[12.5px] font-medium">
          {files.length} changed file{files.length === 1 ? "" : "s"}
        </span>
        <span className="font-mono text-[11px] text-emerald-500">
          +{insertions}
        </span>
        <span className="font-mono text-[11px] text-destructive">
          -{deletions}
        </span>
        <span className="flex-1" />
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          size={12}
          className={cn(
            "text-muted-foreground/60 transition-transform",
            expanded && "rotate-180",
          )}
        />
      </button>
      {expanded ? (
        <div className="space-y-0.5 px-0.5 pb-1">
          {files.map((file) => {
            const open = openPath === file.path;
            return (
              <div key={file.path}>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setOpenPath(open ? null : file.path)}
                    title={file.path}
                    aria-expanded={open}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left text-[11.5px] transition-colors hover:bg-foreground/[0.05]"
                  >
                    <span className="w-12 shrink-0 truncate text-[10px] text-muted-foreground/70 uppercase">
                      {file.operation}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono">
                      {file.path}
                    </span>
                    {file.insertions > 0 ? (
                      <span className="shrink-0 font-mono text-[10px] text-emerald-500">
                        +{file.insertions}
                      </span>
                    ) : null}
                    {file.deletions > 0 ? (
                      <span className="shrink-0 font-mono text-[10px] text-destructive">
                        -{file.deletions}
                      </span>
                    ) : null}
                  </button>
                  {onOpenDiff ? (
                    <button
                      type="button"
                      onClick={() => onOpenDiff(file.path)}
                      title="Open in a diff tab"
                      aria-label={`Open ${file.path} in a diff tab`}
                      className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground/60 transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                    >
                      <HugeiconsIcon
                        icon={ArrowUpRight01Icon}
                        size={11}
                        strokeWidth={2}
                      />
                    </button>
                  ) : null}
                </div>
                {open ? (
                  file.patch ? (
                    <pre className="mt-0.5 max-h-72 overflow-auto rounded bg-background/60 py-1 font-mono text-[11px] leading-relaxed">
                      {file.patch.split("\n").map((line, index) => (
                        <PatchLine key={index} line={line} />
                      ))}
                    </pre>
                  ) : (
                    <p className="mt-0.5 px-1.5 pb-1 text-[11px] text-muted-foreground/70">
                      No patch was sent for this file. Open it in a diff tab.
                    </p>
                  )
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
