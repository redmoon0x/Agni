import {
  acpModeState,
  mergeConfigOptions,
  parseAgentCapabilities,
  parseAgentInfo,
  parseAuthMethods,
  parseCommands,
  parseConfigOptions,
  parseEndTurnUsage,
  parseModelState,
  parseModeState,
  reconcileAcpUserMessage,
  reduceAcpMessage,
} from "@/modules/acp-agent/acpState";
import type {
  AcpConnectionStatus,
  AcpElicitationRequest,
  AcpPermissionRequest,
  AcpSessionConfig,
  AcpState,
} from "@/modules/acp-agent/types";
import { INITIAL_ACP_STATE } from "@/modules/acp-agent/types";

export type AcpStore = AcpState & {
  connection: AcpConnectionStatus;
  processError: string | null;
  diagnostic: string | null;
};

export const INITIAL_ACP_STORE: AcpStore = {
  ...INITIAL_ACP_STATE,
  connection: "idle",
  processError: null,
  diagnostic: null,
};

export type AcpSetupStep =
  | "initialize"
  | "session/new"
  | "session/load"
  | "session/resume"
  | "session/fork";

/**
 * Every input that can change projected ACP state. The transport (`store.ts`)
 * owns request correlation and process lifecycle; this module owns the mapping
 * from wire facts to UI state so it can be replayed and tested without Tauri.
 */
export type AcpFrame =
  | { kind: "rpc"; message: Record<string, unknown> }
  | { kind: "stderr"; message: string }
  | { kind: "protocol_error"; message: string }
  | { kind: "exit"; code: number | null }
  | {
      kind: "response";
      id: number | string;
      method: string;
      result: unknown;
      error: unknown;
      /** Local optimistic message id, needed to reconcile v2 prompt responses. */
      promptLocalMessageId?: string | null;
    }
  | {
      kind: "setup";
      step: AcpSetupStep;
      result: unknown;
      sessionConfig?: AcpSessionConfig | null;
    }
  | {
      kind: "request";
      request: "permission";
      value: AcpPermissionRequest;
    }
  | {
      kind: "request";
      request: "elicitation";
      value: AcpElicitationRequest;
    }
  | {
      kind: "request";
      request: "elicitation/complete";
      elicitationId: string;
    }
  | {
      kind: "connection";
      connection: AcpConnectionStatus;
      processError?: string | null;
      diagnostic?: string | null;
      sessionConfig?: AcpSessionConfig | null;
    };

export function reduceAcpFrame(state: AcpStore, frame: AcpFrame): AcpStore {
  switch (frame.kind) {
    case "rpc":
      return reduceAcpMessage(state, frame.message) as AcpStore;
    case "stderr":
      return { ...state, diagnostic: frame.message };
    case "protocol_error":
      return {
        ...state,
        rpcError: frame.message,
        isStreaming: false,
        permission: null,
        pendingPermissions: [],
        elicitation: null,
        pendingElicitations: [],
      };
    case "exit":
      return {
        ...state,
        connection: "exited",
        sessionId: null,
        isStreaming: false,
        permission: null,
        pendingPermissions: [],
        elicitation: null,
        pendingElicitations: [],
        processError:
          state.diagnostic ??
          (frame.code === 0 || frame.code === null
            ? null
            : `The agent exited with code ${frame.code}`),
      };
    case "response":
      return reduceAcpResponse(state, frame);
    case "setup":
      return reduceAcpSetup(state, frame);
    case "request":
      return reduceAcpRequest(state, frame);
    case "connection":
      return {
        ...state,
        connection: frame.connection,
        processError:
          frame.processError === undefined
            ? state.processError
            : frame.processError,
        diagnostic:
          frame.diagnostic === undefined ? state.diagnostic : frame.diagnostic,
        sessionConfig:
          frame.sessionConfig === undefined
            ? state.sessionConfig
            : frame.sessionConfig,
      };
    default:
      return state;
  }
}

function reduceAcpResponse(
  state: AcpStore,
  frame: Extract<AcpFrame, { kind: "response" }>,
): AcpStore {
  const { result, error, method } = frame;
  if (method !== "session/prompt") return state;

  const object = asObject(result);
  let next = state;

  if (object && "usage" in object && !error) {
    next = { ...next, usage: parseEndTurnUsage(object.usage, next.usage) };
  }
  if (next.notice?.kind === "retry") {
    next = { ...next, notice: null };
  }

  if (next.protocolVersion === 1) {
    // v1 reports the outcome on the prompt response itself.
    return {
      ...next,
      isStreaming: false,
      sessionState: "idle",
      lastStopReason: error
        ? "error"
        : typeof object?.stopReason === "string"
          ? object.stopReason
          : null,
      lastStopError: error ? errorText(error) : null,
    };
  }

  const messageId =
    typeof object?.messageId === "string" ? object.messageId : null;
  if (messageId && frame.promptLocalMessageId) {
    next = reconcileAcpUserMessage(
      next,
      frame.promptLocalMessageId,
      messageId,
    ) as AcpStore;
  }
  if (error) {
    // In v2 an error response means the message was never inserted; the turn
    // never started, so there is no stop reason to report.
    return { ...next, isStreaming: false, sessionState: "idle" };
  }
  return next;
}

function reduceAcpSetup(
  state: AcpStore,
  frame: Extract<AcpFrame, { kind: "setup" }>,
): AcpStore {
  const result = asObject(frame.result);
  if (frame.step === "initialize") {
    return {
      ...state,
      protocolVersion:
        result?.protocolVersion === 1 || result?.protocolVersion === 2
          ? result.protocolVersion
          : state.protocolVersion,
      agentInfo: parseAgentInfo(result?.info ?? result?.agentInfo),
      capabilities: parseAgentCapabilities(
        result?.capabilities ?? result?.agentCapabilities,
      ),
      authMethods: parseAuthMethods(result?.authMethods),
    };
  }

  if (frame.step === "session/new") {
    const configOptions = parseConfigOptions(result?.configOptions);
    const modeState = acpModeState({
      modeState: parseModeState(result?.modes),
      configOptions,
    });
    return {
      ...state,
      connection: "ready",
      processError: null,
      sessionId:
        typeof result?.sessionId === "string" ? result.sessionId : null,
      configOptions,
      commands: parseCommands(result?.availableCommands),
      modeState,
      currentMode: modeState?.currentModeId ?? null,
      modelState: parseModelState(result?.models),
      sessionConfig:
        frame.sessionConfig === undefined
          ? state.sessionConfig
          : frame.sessionConfig,
    };
  }

  if (frame.step === "session/resume") {
    const configOptions = mergeConfigOptions(
      state.configOptions,
      result?.configOptions,
    );
    const modeState = acpModeState({
      modeState:
        result?.modes === undefined
          ? state.modeState
          : parseModeState(result.modes),
      configOptions,
    });
    return {
      ...state,
      sessionId:
        typeof result?.sessionId === "string"
          ? result.sessionId
          : state.sessionId,
      configOptions,
      commands: Array.isArray(result?.availableCommands)
        ? parseCommands(result.availableCommands)
        : state.commands,
      modeState,
      currentMode: modeState?.currentModeId ?? null,
      modelState:
        result?.models === undefined
          ? state.modelState
          : parseModelState(result.models),
      permission: null,
      pendingPermissions: [],
      elicitation: null,
      pendingElicitations: [],
    };
  }

  if (frame.step === "session/load") {
    const configOptions = parseConfigOptions(result?.configOptions);
    const modeState = acpModeState({
      modeState: parseModeState(result?.modes),
      configOptions,
    });
    return {
      ...state,
      sessionId:
        typeof result?.sessionId === "string"
          ? result.sessionId
          : state.sessionId,
      configOptions,
      commands: parseCommands(result?.availableCommands),
      modeState,
      currentMode: modeState?.currentModeId ?? null,
      modelState:
        result?.models === undefined
          ? state.modelState
          : parseModelState(result.models),
      permission: null,
      pendingPermissions: [],
      elicitation: null,
      pendingElicitations: [],
    };
  }

  // session/fork
  const configOptions = parseConfigOptions(result?.configOptions);
  const modeState = acpModeState({
    modeState: parseModeState(result?.modes),
    configOptions,
  });
  return {
    ...state,
    sessionId:
      typeof result?.sessionId === "string"
        ? result.sessionId
        : state.sessionId,
    configOptions,
    commands: parseCommands(result?.availableCommands),
    modeState,
    currentMode: modeState?.currentModeId ?? null,
    modelState: parseModelState(result?.models),
    permission: null,
    pendingPermissions: [],
    elicitation: null,
    pendingElicitations: [],
  };
}

function reduceAcpRequest(
  state: AcpStore,
  frame: Extract<AcpFrame, { kind: "request" }>,
): AcpStore {
  if (frame.request === "permission") {
    // A second request while one is pending queues behind it. Overwriting would
    // drop the first request's id, and the agent would wait on it forever.
    if (state.permission) {
      return {
        ...state,
        pendingPermissions: [...state.pendingPermissions, frame.value],
      };
    }
    return { ...state, permission: frame.value };
  }
  if (frame.request === "elicitation") {
    if (state.elicitation) {
      return {
        ...state,
        pendingElicitations: [...state.pendingElicitations, frame.value],
      };
    }
    return { ...state, elicitation: frame.value };
  }
  // elicitation/complete: clears the matching URL elicitation, queued or shown.
  const current = state.elicitation;
  const isShown =
    current?.mode === "url" && current.elicitationId === frame.elicitationId;
  if (isShown) {
    return {
      ...state,
      elicitation: state.pendingElicitations[0] ?? null,
      pendingElicitations: state.pendingElicitations.slice(1),
    };
  }
  return {
    ...state,
    pendingElicitations: state.pendingElicitations.filter(
      (entry) =>
        !(entry.mode === "url" && entry.elicitationId === frame.elicitationId),
    ),
  };
}

export function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function errorText(error: unknown): string {
  const object = asObject(error);
  if (object) {
    const message = typeof object.message === "string" ? object.message : null;
    const code = typeof object.code === "number" ? object.code : null;
    if (message) {
      const base = code === null ? message : `${message} (code ${code})`;
      if (code === -32000) {
        return `${base}. Authenticate in a terminal (e.g. \`opencode auth login\`).`;
      }
      return base;
    }
  }
  return String(error);
}
