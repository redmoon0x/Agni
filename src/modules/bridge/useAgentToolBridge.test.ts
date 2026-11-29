import { describe, expect, it, vi } from "vitest";
import {
  type AgentToolHandlers,
  runTool,
} from "@/modules/bridge/useAgentToolBridge";

function handlers(patch: Partial<AgentToolHandlers> = {}): AgentToolHandlers {
  return {
    getContext: () => ({}),
    openFile: () => {},
    showDiff: () => {},
    notify: () => {},
    askUser: async () => null,
    spawnThread: async () => ({ threadId: 1, agent: "claude" }),
    setTitle: () => {},
    runProject: async () => ({ started: false, previewUrl: null }),
    previewFile: () => {},
    ...patch,
  };
}

describe("agni_spawn_thread", () => {
  it("forwards a prompt from a thread that was not itself spawned", async () => {
    const spawnThread = vi.fn(async () => ({ threadId: 7, agent: "claude" }));
    const result = await runTool(
      {
        requestId: "1",
        name: "agni_spawn_thread",
        args: { prompt: "audit the flaky test" },
        depth: 0,
      },
      handlers({ spawnThread }),
    );
    expect(result).toEqual({ threadId: 7, agent: "claude" });
    expect(spawnThread).toHaveBeenCalledWith({
      prompt: "audit the flaky test",
      agent: null,
      title: null,
      depth: 0,
    });
  });

  it("refuses a spawned thread spawning again", async () => {
    const spawnThread = vi.fn();
    await expect(
      runTool(
        {
          requestId: "2",
          name: "agni_spawn_thread",
          args: { prompt: "more" },
          depth: 1,
        },
        handlers({ spawnThread }),
      ),
    ).rejects.toThrow("cannot spawn further");
    expect(spawnThread).not.toHaveBeenCalled();
  });

  it("validates the prompt before opening anything", async () => {
    const spawnThread = vi.fn();
    await expect(
      runTool(
        { requestId: "3", name: "agni_spawn_thread", args: {}, depth: 0 },
        handlers({ spawnThread }),
      ),
    ).rejects.toThrow("needs a prompt");
    await expect(
      runTool(
        {
          requestId: "4",
          name: "agni_spawn_thread",
          args: { prompt: "x".repeat(4001) },
          depth: 0,
        },
        handlers({ spawnThread }),
      ),
    ).rejects.toThrow("over 4000 characters");
    expect(spawnThread).not.toHaveBeenCalled();
  });
});

describe("agni_set_title", () => {
  it("uses the calling session key and bounds the title", async () => {
    const setTitle = vi.fn();
    await runTool(
      {
        requestId: "5",
        name: "agni_set_title",
        args: { title: "Fix login redirect" },
        sessionKey: "opencode::D:/Agni:local:",
      },
      handlers({ setTitle }),
    );
    expect(setTitle).toHaveBeenCalledWith(
      "Fix login redirect",
      "opencode::D:/Agni:local:",
    );
    await expect(
      runTool(
        {
          requestId: "6",
          name: "agni_set_title",
          args: { title: "x".repeat(121) },
        },
        handlers({ setTitle }),
      ),
    ).rejects.toThrow("over 120 characters");
  });
});
