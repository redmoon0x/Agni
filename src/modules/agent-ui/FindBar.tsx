import { Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Find bar for an agent thread. It owns only its input; the caller keeps the
 * query, the hit count and the active index so the highlight can live in the
 * transcript renderer.
 *
 * Enter and Shift+Enter step, Escape closes and returns focus, matching a
 * browser's find bar so the interaction needs no explanation.
 */
export function AgentFindBar({
  query,
  onQuery,
  total,
  active,
  onStep,
  onClose,
}: {
  query: string;
  onQuery: (value: string) => void;
  total: number;
  /** 0-based index of the focused hit, or -1 when none is focused. */
  active: number;
  onStep: (direction: 1 | -1) => void;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const empty = query.trim().length === 0;
  return (
    <div className="flex items-center gap-1.5 border-b border-border/60 px-2 py-1.5">
      <HugeiconsIcon
        icon={Search01Icon}
        size={12}
        className="shrink-0 text-muted-foreground"
      />
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            onStep(event.shiftKey ? -1 : 1);
          }
        }}
        placeholder="Find in thread"
        aria-label="Find in thread"
        className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted-foreground/60"
      />
      <span
        className={cn(
          "shrink-0 font-mono text-[11px] tabular-nums",
          empty || total > 0 ? "text-muted-foreground" : "text-destructive",
        )}
        aria-live="polite"
      >
        {empty ? "" : total === 0 ? "no matches" : `${active + 1}/${total}`}
      </span>
      <button
        type="button"
        onClick={() => onStep(-1)}
        disabled={total === 0}
        aria-label="Previous match"
        title="Previous match (Shift+Enter)"
        className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
      >
        Prev
      </button>
      <button
        type="button"
        onClick={() => onStep(1)}
        disabled={total === 0}
        aria-label="Next match"
        title="Next match (Enter)"
        className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
      >
        Next
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close find"
        title="Close (Escape)"
        className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        <HugeiconsIcon icon={Cancel01Icon} size={12} />
      </button>
    </div>
  );
}
