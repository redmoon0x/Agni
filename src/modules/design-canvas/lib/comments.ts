import { native } from "@/lib/native";
import type { WorkspaceEnv } from "@/modules/workspace";
import {
  type ArtboardComment,
  appendComment,
  COMMENTS_FILE,
  parseComments,
} from "./artboards";

/** `D:/repo` from `D:/repo/.agni/design/home.html`, or null when outside one. */
export function artboardRoot(path: string): string | null {
  const normalized = path.replace(/\\/g, "/");
  const marker = normalized.toLowerCase().lastIndexOf("/.agni/design/");
  if (marker <= 0) return null;
  return normalized.slice(0, marker);
}

/**
 * Appends one element comment to the project's comment log. The agent reads it
 * through `agni_design_comments`, so notes survive the composer being cleared.
 */
export async function recordArtboardComment(
  input: {
    path: string;
    selector: string;
    label: string;
    note: string;
    rect: { x: number; y: number; width: number; height: number };
  },
  workspace: WorkspaceEnv,
): Promise<void> {
  const root = artboardRoot(input.path);
  if (!root) return;
  const file = `${root}/${COMMENTS_FILE}`;
  const current = await native
    .fsReadFile(file, workspace)
    .then((result) => (result.kind === "text" ? result.content : null))
    .catch(() => null);
  let existing: unknown = null;
  if (current) {
    try {
      existing = JSON.parse(current);
    } catch {
      existing = null;
    }
  }
  const comment: ArtboardComment = {
    name: input.path.replace(/\\/g, "/").split("/").pop() ?? "",
    selector: input.selector,
    label: input.label,
    note: input.note,
    rect: input.rect,
    at: Date.now(),
  };
  const next = appendComment(parseComments(existing), comment);
  await native.fsCreateDir(`${root}/.agni/design`, workspace).catch(() => {});
  await native.fsWriteFile(
    file,
    JSON.stringify(next, null, 2),
    workspace,
    "design",
  );
}
