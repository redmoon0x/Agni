import { describe, expect, it } from "vitest";
import { lastCommands, rememberCommands } from "./commandCatalog";

describe("command catalog cache", () => {
  it("keeps the last non-empty catalog per agent", () => {
    rememberCommands("opencode", [
      { name: "review", source: "agent" },
    ]);
    expect(lastCommands("opencode")).toEqual([
      { name: "review", source: "agent" },
    ]);
    rememberCommands("opencode", []);
    expect(lastCommands("opencode")).toHaveLength(1);
    expect(lastCommands("kilo")).toEqual([]);
  });
});
