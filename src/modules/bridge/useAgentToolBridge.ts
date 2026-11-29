import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { replyToAgentTool, watchAgentBridge } from "@/modules/bridge/client";

/** Emitted by Rust for every UI-acting tool call. */
export const AGENT_TOOL_EVENT = "agni://tool-call";

export type AgentToolRequest = {
  requestId: string;
  name: string;
  args: Record<string, unknown>;
  /** How deep the calling thread is in the agent-spawned chain. */
  depth?: number;
  /** ACP session key of the calling thread, used for per-thread actions. */
  sessionKey?: string;
};

export type AgentToolHandlers = {
  getContext: () => unknown;
  openFile: (path: string, line?: number) => void;
  showDiff: (path: string) => void;
  notify: (message: string, tone: "info" | "warning") => void;
  askUser: (question: string, options: string[]) => Promise<string | null>;
  /** Open a sibling thread for the agent; refuses when it would nest. */
  spawnThread: (request: {
    prompt: string;
    agent: string | null;
    title: string | null;
    /** Depth of the calling thread, already validated by Rust. */
    depth: number;
  }) => Promise<{ threadId: number | null; agent: string | null }>;
  /** Set the calling thread's display title; a user rename still wins. */
  setTitle: (title: string, sessionKey: string | null) => void;
  /** Run the project's declared run contract. */
  runProject: () => Promise<{ started: boolean; previewUrl: string | null }>;
  /** Open one project file in the preview surface. */
  previewFile: (path: string) => void;
};

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function strList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Exported for tests; the hook is the only production caller. */
export async function runTool(
  request: AgentToolRequest,
  handlers: AgentToolHandlers,
): Promise<unknown> {
  const { args } = request;
  switch (request.name) {
    case "agni_get_context":
      return Promise.resolve(handlers.getContext());
    case "agni_open_file": {
      const path = str(args.path);
      if (!path) throw new Error("agni_open_file needs a path");
      const line =
        typeof args.line === "number" && Number.isFinite(args.line)
          ? Math.max(1, Math.floor(args.line))
          : undefined;
      handlers.openFile(path, line);
      return Promise.resolve({ opened: path, line: line ?? null });
    }
    case "agni_show_diff": {
      const path = str(args.path);
      if (!path) throw new Error("agni_show_diff needs a path");
      handlers.showDiff(path);
      return Promise.resolve({ shown: path });
    }
    case "agni_notify": {
      const message = str(args.message);
      if (!message) throw new Error("agni_notify needs a message");
      const tone = args.tone === "warning" ? "warning" : "info";
      handlers.notify(message, tone);
      return Promise.resolve({ shown: message });
    }
    case "agni_ask_user": {
      const question = str(args.question);
      if (!question) throw new Error("agni_ask_user needs a question");
      return handlers
        .askUser(question, strList(args.options))
        .then((answer) => ({
          question,
          answer,
          cancelled: answer === null,
        }));
    }
    case "agni_spawn_thread": {
      const prompt = str(args.prompt);
      if (!prompt) throw new Error("agni_spawn_thread needs a prompt");
      if (prompt.length > 4000) {
        throw new Error("agni_spawn_thread prompt is over 4000 characters");
      }
      const depth =
        typeof request.depth === "number" && Number.isFinite(request.depth)
          ? Math.max(0, Math.floor(request.depth))
          : 0;
      if (depth >= 1) {
        throw new Error(
          "This thread was spawned by another thread and cannot spawn further",
        );
      }
      return handlers.spawnThread({
        prompt,
        agent: str(args.agent),
        title: str(args.title),
        depth,
      });
    }
    case "agni_set_title": {
      const title = str(args.title)?.trim();
      if (!title) throw new Error("agni_set_title needs a title");
      if (title.length > 120) {
        throw new Error("agni_set_title title is over 120 characters");
      }
      handlers.setTitle(title, str(request.sessionKey));
      return Promise.resolve({ title });
    }
    case "agni_run_project":
      return handlers.runProject();
    case "agni_preview_file": {
      const path = str(args.path);
      if (!path) throw new Error("agni_preview_file needs a path");
      handlers.previewFile(path);
      return Promise.resolve({ opened: path });
    }
    default:
      // The Rust side allowlists names, so this only happens when the two
      // halves disagree. Fail the call so the agent can recover.
      return Promise.reject(new Error(`Agni cannot serve ${request.name}`));
  }
}

/**
 * Serves the `agni_*` MCP tools that act on the UI. Every request is answered,
 * including unknown names, so a host tool call can never block a session until
 * the Rust timeout.
 */
export function useAgentToolBridge(handlers: AgentToolHandlers): void {
  useEffect(() => watchAgentBridge(), []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen<AgentToolRequest>(AGENT_TOOL_EVENT, (event) => {
      if (disposed) return;
      const request = event.payload;
      if (!request?.requestId) return;
      void replyToAgentTool(request.requestId, () =>
        runTool(request, handlers),
      );
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [handlers]);
}
