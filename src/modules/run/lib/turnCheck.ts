import { invoke } from "@tauri-apps/api/core";
import { fsReadFile } from "@/lib/native";
import type { WorkspaceEnv } from "@/modules/workspace";

export type TurnCheckReport = {
  checked: boolean;
  name?: string;
  ok?: boolean;
  output?: string;
  truncated?: boolean;
  reason?: string;
};

type CommandOutput = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
};

const OUTPUT_LIMIT = 4000;

/** One repair per run; a manual send starts a new budget. */
const repaired = new Set<string>();
const manualSends = new Map<string, number>();

export function noteManualSend(sessionKey: string): void {
  repaired.delete(sessionKey);
  manualSends.set(sessionKey, (manualSends.get(sessionKey) ?? 0) + 1);
}

export function manualSendCount(sessionKey: string): number {
  return manualSends.get(sessionKey) ?? 0;
}

export function markRepaired(sessionKey: string): void {
  repaired.add(sessionKey);
}

export function shouldRepair(
  report: TurnCheckReport,
  sessionKey: string,
): boolean {
  return report.checked && report.ok === false && !repaired.has(sessionKey);
}

/** The bounded failure output, in the same shape PandaCode queues. */
export function repairPrompt(report: TurnCheckReport): string {
  const name = report.name ?? "project checks";
  const output = (report.output ?? "").trim();
  return `Project checks failed after your last turn (${name}). Fix the failures before anything else; do not start new work.${
    output
      ? `

\`\`\`
${output}
\`\`\``
      : ""
  }`;
}

async function readText(
  path: string,
  workspace: WorkspaceEnv,
): Promise<string | null> {
  try {
    const result = await fsReadFile(path, workspace);
    return result.kind === "text" ? result.content : null;
  } catch {
    return null;
  }
}

function joinPath(root: string, name: string): string {
  return `${root.replace(/[\\/]+$/, "")}/${name}`;
}

type Plan = { name: string; command: string };

/** The checkout's own fast check, or null when its manifests declare none. */
export async function planTurnCheck(
  root: string,
  workspace: WorkspaceEnv,
): Promise<Plan | null> {
  const packageText = await readText(joinPath(root, "package.json"), workspace);
  if (packageText) {
    try {
      const parsed: unknown = JSON.parse(packageText);
      const scripts =
        typeof parsed === "object" && parsed !== null
          ? (parsed as { scripts?: unknown }).scripts
          : null;
      const test =
        typeof scripts === "object" && scripts !== null
          ? (scripts as { test?: unknown }).test
          : null;
      if (typeof test === "string" && test.trim()) {
        return { name: "npm test", command: "npm test --silent" };
      }
    } catch {
      // A malformed package.json declares nothing.
    }
  }
  const cargo = await readText(joinPath(root, "Cargo.toml"), workspace);
  if (cargo !== null) return { name: "cargo check", command: "cargo check" };
  return null;
}

function tail(text: string): { output: string; truncated: boolean } {
  const trimmed = text.trim();
  if (trimmed.length <= OUTPUT_LIMIT) {
    return { output: trimmed, truncated: false };
  }
  return {
    output: trimmed.slice(trimmed.length - OUTPUT_LIMIT),
    truncated: true,
  };
}

/** Runs the declared check. No plan, a timeout or a start failure is skipped, not failed. */
export async function runTurnCheck(
  root: string,
  workspace: WorkspaceEnv,
): Promise<TurnCheckReport> {
  const plan = await planTurnCheck(root, workspace);
  if (!plan) {
    return { checked: false, reason: "This project declares no fast check." };
  }
  let result: CommandOutput;
  try {
    result = await invoke<CommandOutput>("shell_run_command", {
      command: plan.command,
      cwd: root,
      timeoutSecs: 120,
      workspace,
    });
  } catch (error) {
    return {
      checked: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
  if (result.timedOut || result.exitCode === null) {
    return { checked: false, reason: `${plan.name} did not finish` };
  }
  if (result.exitCode === 0) {
    return { checked: true, name: plan.name, ok: true };
  }
  const combined = result.stdout.trim() ? result.stdout : result.stderr;
  const bounded = tail(combined);
  return {
    checked: true,
    name: plan.name,
    ok: false,
    output: bounded.output,
    truncated: bounded.truncated || result.truncated,
  };
}
