import { describe, expect, it } from "vitest";
import { acpTurnFiles } from "@/modules/acp-agent/lib/turnFiles";
import type { AcpMessage, AcpToolCall } from "@/modules/acp-agent/types";

function user(id: string, sequence: number): AcpMessage {
  return { id, role: "user", text: "", content: [], sequence } as AcpMessage;
}

function diffTool(
  sequence: number,
  path: string,
  patch: string | null,
  oldText: string | null = null,
  newText = "",
): AcpToolCall {
  return {
    id: `tool-${sequence}`,
    title: "edit",
    name: "edit",
    kind: "edit",
    status: "completed",
    sequence,
    locations: [],
    rawInput: null,
    rawOutput: null,
    content: [
      {
        type: "diff",
        path,
        oldText,
        newText,
        changes: [],
        patch,
        patchFormat: patch ? "git_patch" : null,
      },
    ],
  } as AcpToolCall;
}

describe("acpTurnFiles", () => {
  it("carries the unified patch so the turn card can show the diff inline", () => {
    const patch = "--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-old\n+new";
    const turns = acpTurnFiles(
      [user("u1", 1)],
      [diffTool(2, "src/a.ts", patch)],
    );
    expect(turns).toHaveLength(1);
    expect(turns[0].files[0]).toMatchObject({
      path: "src/a.ts",
      insertions: 1,
      deletions: 1,
      patch,
    });
  });

  it("joins patches when one turn touches a file twice", () => {
    const turns = acpTurnFiles(
      [user("u1", 1)],
      [diffTool(2, "src/a.ts", "+one"), diffTool(3, "src/a.ts", "+two")],
    );
    expect(turns[0].files[0].patch).toBe("+one\n+two");
    expect(turns[0].files[0].insertions).toBe(2);
  });

  it("leaves patch null when the agent sent only text", () => {
    const turns = acpTurnFiles(
      [user("u1", 1)],
      [diffTool(2, "src/a.ts", null, "old", "new")],
    );
    expect(turns[0].files[0].patch).toBeNull();
  });
});
