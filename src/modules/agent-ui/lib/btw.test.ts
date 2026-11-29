import { describe, expect, it } from "vitest";
import {
  btwPrompt,
  btwTitle,
  mainThreadContext,
  parseBtwCommand,
} from "@/modules/agent-ui/lib/btw";

describe("mainThreadContext", () => {
  it("keeps the visible exchange and drops thoughts", () => {
    const context = mainThreadContext([
      { role: "user", text: "add a delete button" },
      { role: "thought", text: "internal reasoning" },
      { role: "agent", text: "Done. Added it to the row." },
    ]);
    expect(context).toBe(
      [
        "Main thread context:",
        "User: add a delete button",
        "Agent: Done. Added it to the row.",
      ].join("\n"),
    );
  });

  it("keeps the newest text when the budget is tight", () => {
    const context = mainThreadContext(
      [
        { role: "user", text: "old message that will not fit" },
        { role: "agent", text: "newest answer" },
      ],
      40,
    );
    expect(context).toContain("older messages left out");
    expect(context).toContain("Agent: newest answer");
    expect(context).not.toContain("old message");
  });

  it("returns nothing for an empty thread", () => {
    expect(mainThreadContext([])).toBe("");
    expect(mainThreadContext([{ role: "user", text: "   " }])).toBe("");
  });
});

describe("btwPrompt", () => {
  it("puts the question first and the context after it", () => {
    expect(
      btwPrompt("  why is the build slow?  ", "Main thread context:\nUser: hi"),
    ).toBe("why is the build slow?\n\nMain thread context:\nUser: hi");
    expect(btwPrompt("plain", "")).toBe("plain");
  });

  it("shortens long questions for the tab title", () => {
    expect(btwTitle("short   question")).toBe("BTW: short question");
    expect(btwTitle("x".repeat(60))).toBe(`BTW: ${"x".repeat(40)}...`);
  });
});

describe("parseBtwCommand", () => {
  it("reads only a whole-prompt /btw", () => {
    expect(parseBtwCommand("/btw why is the build slow?")).toEqual({
      question: "why is the build slow?",
    });
    expect(parseBtwCommand("  /btw   spaced  ")).toEqual({
      question: "spaced",
    });
    expect(parseBtwCommand("/btw")).toEqual({ question: "" });
    expect(parseBtwCommand("/btwx do it")).toBeNull();
    expect(parseBtwCommand("ask /btw later")).toBeNull();
  });
});
