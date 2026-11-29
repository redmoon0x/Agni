import { describe, expect, it } from "vitest";
import {
  detectAtToken,
  hasSlashCommand,
  detectSlashToken,
  replaceAtToken,
  replaceSlashToken,
} from "@/modules/agent-ui/lib/tokens";

describe("detectAtToken", () => {
  it("detects a mention at the start and after whitespace", () => {
    expect(detectAtToken("@src", 4)).toEqual({ query: "src", start: 0 });
    expect(detectAtToken("look at @src/ap", 15)).toEqual({
      query: "src/ap",
      start: 8,
    });
  });

  it("ignores an @ inside a word or followed by whitespace", () => {
    expect(detectAtToken("mail@host", 9)).toBeNull();
    expect(detectAtToken("@ src", 5)).toBeNull();
  });

  it("only looks before the caret", () => {
    expect(detectAtToken("@src done", 4)?.query).toBe("src");
  });
});

describe("replaceAtToken", () => {
  it("replaces the token and returns the next caret", () => {
    const value = "open @sr please";
    const token = detectAtToken(value, 8);
    expect(token).not.toBeNull();
    if (!token) return;
    const result = replaceAtToken(value, token, "src/main.ts");
    expect(result.value).toBe("open @src/main.ts  please");
    expect(result.caret).toBe("open @src/main.ts ".length);
  });
});

describe("detectSlashToken", () => {
  it("detects a command at the start and mid-prompt", () => {
    expect(detectSlashToken("/revi", 5)).toEqual({ query: "revi", start: 0 });
    expect(detectSlashToken("/", 1)).toEqual({ query: "", start: 0 });
    expect(detectSlashToken("run the tests then /rev", 23)).toEqual({
      query: "rev",
      start: 19,
    });
    expect(detectSlashToken("after @src/main.ts /rev", 23)).toEqual({
      query: "rev",
      start: 19,
    });
  });

  it("ignores slashes inside a word or a finished command", () => {
    expect(detectSlashToken("src/a.ts", 8)).toBeNull();
    expect(detectSlashToken("/cmd now", 8)).toBeNull();
  });

  it("replaces only the token under the caret", () => {
    const token = detectSlashToken("fix this /rev", 13);
    expect(token).not.toBeNull();
    if (!token) return;
    expect(replaceSlashToken("fix this /rev now", token, "review")).toEqual({
      value: "fix this /review  now",
      caret: 17,
    });
  });
});

describe("hasSlashCommand", () => {
  it("finds a command at the start or later in the prompt", () => {
    expect(hasSlashCommand("/review the diff")).toBe(true);
    expect(hasSlashCommand("run tests then /fix it")).toBe(true);
    expect(hasSlashCommand("open src/a.ts")).toBe(false);
    expect(hasSlashCommand("a/b")).toBe(false);
  });
});
