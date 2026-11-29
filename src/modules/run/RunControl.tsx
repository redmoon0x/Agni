import {
  Alert02Icon,
  LinkSquare02Icon,
  PlayIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "@/lib/utils";
import type { RunConfigResult } from "./lib/runConfig";

type Props = {
  state: RunConfigResult;
  onRun: () => void;
  onOpenPreview: () => void;
  className?: string;
};

/**
 * Project-scoped Run, in the status bar because the contract belongs to the
 * project, not to one thread. Nothing renders when a project declares nothing,
 * so an app that never opts in pays no layout cost.
 */
export function RunControl({ state, onRun, onOpenPreview, className }: Props) {
  if (state.kind === "none") return null;

  if (state.kind === "invalid") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] font-medium text-amber-500",
          className,
        )}
        title={state.reason}
      >
        <HugeiconsIcon icon={Alert02Icon} size={10} strokeWidth={2} />
        Run config invalid
      </span>
    );
  }

  return (
    <span className={cn("flex shrink-0 items-center gap-0.5", className)}>
      <button
        type="button"
        onClick={onRun}
        title={`${state.config.command} (runs in the project root)`}
        className="inline-flex items-center gap-1 rounded border border-border/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-foreground"
      >
        <HugeiconsIcon icon={PlayIcon} size={10} strokeWidth={2} />
        {state.config.label}
      </button>
      {state.config.previewUrl ? (
        <button
          type="button"
          onClick={onOpenPreview}
          title={state.config.previewUrl}
          aria-label="Open the project preview"
          className="grid size-5 place-items-center rounded text-muted-foreground/70 transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
        >
          <HugeiconsIcon icon={LinkSquare02Icon} size={10} strokeWidth={2} />
        </button>
      ) : null}
    </span>
  );
}
