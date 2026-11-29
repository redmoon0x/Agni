import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { native } from "@/lib/native";
import type { WorkspaceEnv } from "@/modules/workspace";
import {
  parseRunConfig,
  RUN_CONFIG_PATH,
  type RunConfigResult,
} from "./lib/runConfig";

function configPath(root: string): string {
  return `${root.replace(/\\/g, "/").replace(/\/+$/, "")}/${RUN_CONFIG_PATH}`;
}

/**
 * The project's declared run contract, re-read when that one file is written so
 * editing `.agni/run.json` takes effect without a reload.
 */
export function useRunConfig(
  root: string | null,
  workspace: WorkspaceEnv,
): RunConfigResult {
  const [result, setResult] = useState<RunConfigResult>({ kind: "none" });

  useEffect(() => {
    if (!root) {
      setResult({ kind: "none" });
      return;
    }
    const path = configPath(root);
    let cancelled = false;

    const read = async () => {
      try {
        const file = await native.fsReadFile(path, workspace);
        if (cancelled) return;
        setResult(
          file.kind === "text"
            ? parseRunConfig(file.content)
            : { kind: "none" },
        );
      } catch {
        if (!cancelled) setResult({ kind: "none" });
      }
    };

    void read();
    let dispose: (() => void) | null = null;
    void listen<{ path?: string }>("fs:file-written", (event) => {
      const written = event.payload?.path;
      if (typeof written !== "string") return;
      if (written.replace(/\\/g, "/").toLowerCase() !== path.toLowerCase())
        return;
      void read();
    }).then((stop) => {
      if (cancelled) stop();
      else dispose = stop;
    });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [root, workspace]);

  return result;
}
