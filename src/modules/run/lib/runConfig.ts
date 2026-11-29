export type RunConfig = {
  /** Shell command run in the project root. */
  command: string;
  /** Opened in a preview tab after a run starts. */
  previewUrl: string | null;
  /** Run label, for the button. */
  label: string;
};

export type RunConfigResult =
  | { kind: "none" }
  | { kind: "invalid"; reason: string }
  | { kind: "ready"; config: RunConfig };

export const RUN_CONFIG_PATH = ".agni/run.json";

const MAX_COMMAND = 500;

/**
 * `.agni/run.json` is the project's declared run contract:
 * `{ "command": "pnpm dev", "previewUrl": "http://localhost:5173" }`.
 * Absent means the project declared nothing, which is not an error.
 */
export function parseRunConfig(text: string | null): RunConfigResult {
  if (text === null || text.trim() === "") return { kind: "none" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { kind: "invalid", reason: `${RUN_CONFIG_PATH} is not valid JSON` };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { kind: "invalid", reason: `${RUN_CONFIG_PATH} must be an object` };
  }
  const command =
    "command" in parsed && typeof parsed.command === "string"
      ? parsed.command.trim()
      : "";
  if (!command) {
    return { kind: "invalid", reason: `${RUN_CONFIG_PATH} needs a command` };
  }
  if (command.length > MAX_COMMAND) {
    return {
      kind: "invalid",
      reason: `command is longer than ${MAX_COMMAND} characters`,
    };
  }
  const rawUrl =
    "previewUrl" in parsed && typeof parsed.previewUrl === "string"
      ? parsed.previewUrl.trim()
      : "";
  if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
    return {
      kind: "invalid",
      reason: "previewUrl must start with http:// or https://",
    };
  }
  const rawLabel =
    "label" in parsed && typeof parsed.label === "string"
      ? parsed.label.trim()
      : "";
  return {
    kind: "ready",
    config: {
      command,
      previewUrl: rawUrl || null,
      label: rawLabel.slice(0, 24) || "Run",
    },
  };
}

/**
 * One line the dock shell can take: change into the project root, then run.
 * `;` works in both POSIX shells and PowerShell, unlike `&&` on Windows
 * PowerShell 5.1.
 */
export function runCommandLine(
  config: RunConfig,
  root: string,
  windows: boolean,
): string {
  const dir = root.replace(/\\/g, windows ? "\\" : "/").replace(/[\\/]+$/, "");
  const quote = (value: string) =>
    windows
      ? `'${value.replace(/'/g, "''")}'`
      : `'${value.replace(/'/g, "'\\''")}'`;
  return `cd ${quote(dir)}; ${config.command}`;
}
