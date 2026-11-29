import {
  type GroupedItem,
  normalizeToolStatus,
  type ToolLike,
} from "./groupToolRuns";

export type TurnMessage = {
  role: string;
  id: string;
};

/**
 * The tool state a turn reports. ACP emits `failed`/`in_progress`/`completed`
 * where Pi emits `error`/`running`/`success`, so the vocabulary is normalized at
 * this boundary rather than compared literally.
 */
export type TurnStatus =
  | "pending"
  | "running"
  | "success"
  | "error"
  | "cancelled";

/**
 * One user turn: the message that started it, the work the agent did, and the
 * answer it ended on.
 *
 * Split rules, so a long turn reads as one unit without hiding what matters:
 * - `activity` is intermediate narration and tool runs, in chronological order.
 *   It goes behind a disclosure.
 * - `answer` is the final agent message, which stays visible.
 * - `exposed` is anything that must never be hidden: a failed tool run, or any
 *   tool run still in flight. A broken step behind a collapsed header is how a
 *   turn lies about what happened.
 */
export type AgentTurn<T extends ToolLike, M extends TurnMessage> = {
  id: string;
  user: M | null;
  activity: GroupedItem<T, M>[];
  exposed: GroupedItem<T, M>[];
  answer: M | null;
  startSequence: number;
  endSequence: number;
};

function isFailure(item: GroupedItem<ToolLike, TurnMessage>): boolean {
  if (item.kind === "tool") {
    return normalizeToolStatus(item.tool.status) === "error";
  }
  if (item.kind === "tool-run") {
    return (
      item.status === "error" ||
      item.status === "running" ||
      item.status === "pending"
    );
  }
  return false;
}

/**
 * Group a grouped timeline into turns. A turn starts at a user message; work
 * before the first user message (a resumed session) forms an opening turn with
 * no user message.
 */
export function groupTurns<T extends ToolLike, M extends TurnMessage>(
  items: readonly GroupedItem<T, M>[],
): AgentTurn<T, M>[] {
  const turns: AgentTurn<T, M>[] = [];
  let current: AgentTurn<T, M> | null = null;
  let answerCandidate: M | null = null;

  const flush = () => {
    if (!current) return;
    const finished = current;
    finished.answer = answerCandidate;
    turns.push(finished);
    current = null;
    answerCandidate = null;
  };

  const start = (sequence: number, user: M | null): AgentTurn<T, M> => {
    const turn: AgentTurn<T, M> = {
      id: user ? `turn:${user.id}` : `open:${sequence}`,
      user,
      activity: [],
      exposed: [],
      answer: null,
      startSequence: sequence,
      endSequence: sequence,
    };
    current = turn;
    return turn;
  };

  for (const item of items) {
    if (item.kind === "message" && item.message.role === "user") {
      flush();
      start(item.sequence, item.message);
      continue;
    }
    const turn = current ?? start(item.sequence, null);
    turn.endSequence = item.sequence;

    if (item.kind === "message" && item.message.role === "agent") {
      // A newer agent message demotes the previous one to narration, so the
      // answer is always the last thing the agent said in this turn.
      if (answerCandidate) {
        turn.activity.push({
          kind: "message",
          message: answerCandidate,
          sequence: item.sequence,
        });
      }
      answerCandidate = item.message;
      continue;
    }
    if (isFailure(item)) {
      turn.exposed.push(item);
      continue;
    }
    turn.activity.push(item);
  }
  flush();
  return turns;
}

/** Whether a turn has anything worth putting behind a disclosure. */
export function turnHasActivity<T extends ToolLike, M extends TurnMessage>(
  turn: AgentTurn<T, M>,
): boolean {
  return turn.activity.length > 0;
}

/** One-line summary of what the turn did, for the disclosure header. */
export function turnSummary<T extends ToolLike, M extends TurnMessage>(
  turn: AgentTurn<T, M>,
): string {
  const counts = new Map<string, number>();
  const tools: T[] = [];
  let messages = 0;
  for (const item of turn.activity) {
    if (item.kind === "message") messages += 1;
    else if (item.kind === "tool") tools.push(item.tool);
    else tools.push(...item.tools);
  }
  for (const tool of tools) {
    const kind = tool.kind?.trim().toLowerCase() || "other";
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }

  const plural = (count: number, one: string, many: string) =>
    count === 1 ? one : many;
  const parts: string[] = [];
  const take = (kinds: string[], one: string, many: string, verb: string) => {
    let total = 0;
    for (const kind of kinds) total += counts.get(kind) ?? 0;
    if (total === 0) return;
    parts.push(`${verb} ${total} ${plural(total, one, many)}`);
    for (const kind of kinds) counts.delete(kind);
  };

  take(["read"], "file", "files", "Read");
  take(["edit", "delete", "move", "write"], "file", "files", "edited");
  take(["execute", "command"], "command", "commands", "ran");
  take(["search", "grep"], "search", "searches", "ran");
  take(["fetch", "browse"], "page", "pages", "fetched");
  take(["task"], "task", "tasks", "ran");
  take(["think"], "thought", "thoughts", "thought");

  let other = 0;
  for (const count of counts.values()) other += count;
  if (other > 0) {
    parts.push(`used ${other} ${plural(other, "tool", "tools")}`);
    if (parts.length === 1) {
      // A turn whose tools never carried a kind still has to say something.
      parts[0] = `${other} ${plural(other, "step", "steps")}`;
    }
  }
  if (messages > 0) {
    parts.push(`${messages} ${plural(messages, "note", "notes")}`);
  }
  if (parts.length > 3) {
    const rest = parts.length - 2;
    const head = parts.slice(0, 2).join(", ");
    return `${head.charAt(0).toUpperCase()}${head.slice(1)} and ${rest} more`;
  }
  const summary = parts.join(", ");
  return summary
    ? `${summary.charAt(0).toUpperCase()}${summary.slice(1)}`
    : summary;
}

/** Worst status across a turn's work, for the card dot. */
export function turnStatus(statuses: readonly TurnStatus[]): TurnStatus {
  if (statuses.includes("error")) return "error";
  if (statuses.includes("running")) return "running";
  if (statuses.includes("pending")) return "pending";
  if (statuses.includes("cancelled")) return "cancelled";
  return "success";
}

/**
 * The action currently executing in a turn, for the card header. Prefers the
 * newest in-flight tool so the header names what is happening ("Editing
 * src/App.tsx") rather than only counting what already happened.
 */
export function turnRunningStep<T extends ToolLike, M extends TurnMessage>(
  turn: AgentTurn<T, M>,
  titleOf: (tool: T) => string | null,
): string | null {
  const items = [...turn.exposed, ...turn.activity];
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item.kind === "tool") {
      const status = normalizeToolStatus(item.tool.status);
      if (status === "running" || status === "pending") {
        return titleOf(item.tool) ?? null;
      }
    } else if (item.kind === "tool-run") {
      if (item.status !== "running" && item.status !== "pending") continue;
      for (let t = item.tools.length - 1; t >= 0; t -= 1) {
        const status = normalizeToolStatus(item.tools[t].status);
        if (status === "running" || status === "pending") {
          return titleOf(item.tools[t]) ?? item.label;
        }
      }
      return item.label;
    }
  }
  return null;
}
