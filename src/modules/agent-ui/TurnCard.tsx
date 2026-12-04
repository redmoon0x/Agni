import { ArrowDown01Icon, Loading03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * One user turn as a single card: the running state on top, the agent's answer
 * visible, and the intermediate work behind a disclosure.
 *
 * Two rules that keep it honest:
 * - Anything still running or failed is rendered outside the disclosure, so a
 *   collapsed header never hides a broken step.
 * - The footer is only added when the caller has something real to put there
 *   (attributed changed files). A turn with no changes gets no footer rather
 *   than a card claiming nothing happened.
 */
export function AgentTurnCard({
  status,
  summary,
  elapsed,
  runningStep,
  answer,
  activity,
  exposed,
  queued,
  footer,
}: {
  status: "success" | "running" | "error" | "pending" | "cancelled";
  /** "12 steps · 2 notes", or empty when the turn did no work. */
  summary: string;
  /** Live or final duration, for example "2m 14s". */
  elapsed?: string | null;
  /** What is executing now, shown in the header while the turn runs. */
  runningStep?: string | null;
  answer: ReactNode;
  activity: ReactNode;
  exposed?: ReactNode;
  /** Prompts waiting behind this turn, shown where they will run, not above the composer. */
  queued?: ReactNode;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const hasActivity = summary.length > 0;
  const running = status === "running" || status === "pending";
  const failed = status === "error";
  const headerText = running && runningStep ? runningStep : summary;
  const headerHasText = hasActivity || (running && Boolean(runningStep));

  return (
    <section
      className={cn(
        "panda-turn-card rounded-2xl border p-1.5",
        failed
          ? "border-destructive/30 bg-destructive/[0.02]"
          : "border-border/60 bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]",
      )}
    >
      <header className="flex min-h-9 items-center gap-2 px-3">
        {failed ? (
          <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
        ) : null}
        {running ? (
          <HugeiconsIcon
            icon={Loading03Icon}
            size={12}
            className="shrink-0 animate-spin text-primary"
          />
        ) : null}
        {headerHasText ? (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left transition-colors hover:text-foreground"
          >
            <span className="min-w-0 truncate text-[12.5px] text-muted-foreground">
              {headerText}
            </span>
            {elapsed ? (
              <span className="ml-auto shrink-0 font-mono text-[11.5px] tabular-nums text-muted-foreground/70">
                {elapsed}
              </span>
            ) : null}
            <HugeiconsIcon
              icon={ArrowDown01Icon}
              size={11}
              className={cn(
                "shrink-0 text-muted-foreground/60 transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-2 text-[12.5px] text-muted-foreground">
            <span className="min-w-0 truncate">
              {running ? (runningStep ?? "Working") : "Answered"}
            </span>
            {elapsed ? (
              <span className="ml-auto shrink-0 font-mono text-[11.5px] tabular-nums text-muted-foreground/70">
                {elapsed}
              </span>
            ) : null}
          </span>
        )}
      </header>

      {open && headerHasText ? (
        <div className="mx-2 mb-1 max-h-96 space-y-1.5 overflow-y-auto border-l border-border/50 py-1 pl-3 pr-2">
          {activity}
        </div>
      ) : null}

      {exposed ? <div className="mx-3 mb-1">{exposed}</div> : null}

      {answer ? (
        <div className="rounded-[10px] border border-border/50 bg-foreground/[0.02] px-3.5 pt-3 pb-1">
          {answer}
        </div>
      ) : null}

      {queued ? <div className="mx-3 mt-1">{queued}</div> : null}

      {footer ? <div className="mt-1 px-1 pb-1">{footer}</div> : null}
    </section>
  );
}
