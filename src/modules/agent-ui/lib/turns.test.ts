import { describe, expect, it } from "vitest";
import {
  groupToolRuns,
  type TimelineItem,
} from "@/modules/agent-ui/lib/groupToolRuns";
import {
  groupTurns,
  turnHasActivity,
  turnRunningStep,
  turnSummary,
} from "@/modules/agent-ui/lib/turns";

type Tool = { id: string; status: string; kind?: string };
type Msg = { id: string; role: string };

function user(id: number): TimelineItem<Tool, Msg> {
  return {
    kind: "message",
    message: { id: String(id), role: "user" },
    sequence: id,
  };
}

function agent(id: number): TimelineItem<Tool, Msg> {
  return {
    kind: "message",
    message: { id: String(id), role: "agent" },
    sequence: id,
  };
}

function thought(id: number): TimelineItem<Tool, Msg> {
  return {
    kind: "message",
    message: { id: String(id), role: "thought" },
    sequence: id,
  };
}

function tool(
  id: number,
  status = "completed",
  kind = "read",
): TimelineItem<Tool, Msg> {
  return { kind: "tool", tool: { id: String(id), status, kind }, sequence: id };
}

function build(items: TimelineItem<Tool, Msg>[]) {
  return groupTurns(groupToolRuns(items, (entry) => entry.kind ?? ""));
}

describe("groupTurns", () => {
  it("splits on user messages so each turn has its own prompt", () => {
    const turns = build([user(1), agent(2), user(3), agent(4)]);
    expect(turns).toHaveLength(2);
    expect(turns[0].user?.id).toBe("1");
    expect(turns[0].answer?.id).toBe("2");
    expect(turns[1].user?.id).toBe("3");
    expect(turns[1].answer?.id).toBe("4");
  });

  it("keeps only the last agent message as the answer", () => {
    const turns = build([user(1), agent(2), agent(3)]);
    expect(turns).toHaveLength(1);
    expect(turns[0].answer?.id).toBe("3");
    expect(turns[0].activity).toHaveLength(1);
  });

  it("puts tool work in activity, not in the answer", () => {
    const turns = build([user(1), tool(2), tool(3), agent(4)]);
    expect(turns[0].answer?.id).toBe("4");
    // Two consecutive tools collapse into one narrated run.
    expect(turns[0].activity).toHaveLength(1);
    expect(turns[0].activity[0].kind).toBe("tool-run");
  });

  it("never hides a failed step behind the disclosure", () => {
    const turns = build([user(1), tool(2, "failed"), agent(3)]);
    expect(turns[0].activity).toHaveLength(0);
    expect(turns[0].exposed).toHaveLength(1);
    expect(turns[0].exposed[0].kind).toBe("tool");
  });

  it("exposes a run that is still in flight", () => {
    const turns = build([
      user(1),
      tool(2, "in_progress", "read"),
      tool(3, "in_progress", "read"),
    ]);
    expect(turns[0].exposed).toHaveLength(1);
    expect(turns[0].exposed[0].kind).toBe("tool-run");
  });

  it("opens a turn with no user message for resumed history", () => {
    const turns = build([agent(1), user(2), agent(3)]);
    expect(turns).toHaveLength(2);
    expect(turns[0].user).toBeNull();
    expect(turns[0].answer?.id).toBe("1");
    expect(turns[1].user?.id).toBe("2");
  });

  it("keeps thought messages as narration", () => {
    const turns = build([user(1), thought(2), agent(3)]);
    expect(turns[0].activity).toHaveLength(1);
    expect(turns[0].answer?.id).toBe("3");
  });

  it("returns nothing for an empty timeline", () => {
    expect(build([])).toEqual([]);
  });

  it("describes what the turn did, by tool kind", () => {
    const turns = build([user(1), tool(2), tool(3), agent(4), agent(5)]);
    expect(turnSummary(turns[0])).toBe("Read 2 files, 1 note");
    expect(turnHasActivity(turns[0])).toBe(true);
  });

  it("falls back to a step count when tools carry no kind", () => {
    const turns = build([
      user(1),
      { kind: "tool", tool: { id: "9", status: "completed" }, sequence: 9 },
    ]);
    expect(turnSummary(turns[0])).toBe("1 step");
  });

  it("reports a turn with only an answer as having no activity", () => {
    const turns = build([user(1), agent(2)]);
    expect(turnHasActivity(turns[0])).toBe(false);
    expect(turnSummary(turns[0])).toBe("");
  });

  it("names the newest in-flight tool as the running step", () => {
    const turns = build([
      user(1),
      tool(2, "completed"),
      tool(3, "in_progress"),
    ]);
    expect(turnRunningStep(turns[0], (t) => t.id)).toBe("3");
  });

  it("has no running step once everything settles", () => {
    const turns = build([user(1), tool(2, "completed"), agent(3)]);
    expect(turnRunningStep(turns[0], (t) => t.id)).toBeNull();
  });
});
