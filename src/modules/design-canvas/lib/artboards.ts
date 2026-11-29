export const DESIGN_DIR = ".agni/design";
export const COMMENTS_FILE = ".agni/design/comments.json";

export type ArtboardEntry = { name: string; bytes: number; modified: number };

export type ArtboardComment = {
  name: string;
  /** CSS selector resolved in the artboard, empty when the element could not be resolved. */
  selector: string;
  label: string;
  note: string;
  rect: { x: number; y: number; width: number; height: number };
  at: number;
};

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

/** Absolute folder path for a project root. */
export function designDir(root: string): string {
  return `${normalizePath(root)}/${DESIGN_DIR}`;
}

export function isArtboardPath(path: string | null): boolean {
  if (!path) return false;
  return normalizePath(path).toLowerCase().includes(`/${DESIGN_DIR}/`);
}

/** Absolute path of an artboard inside a root, refusing anything outside it. */
export function artboardPath(root: string, name: string): string | null {
  const stem = name.trim().replace(/\.html$/i, "");
  if (
    !stem ||
    /[\\/]/.test(stem) ||
    stem.includes("..") ||
    stem.startsWith(".")
  ) {
    return null;
  }
  return `${designDir(root)}/${stem}.html`;
}

export function artboardTitle(path: string): string {
  const file = normalizePath(path).split("/").pop() ?? path;
  return file.replace(/\.html$/i, "");
}

export function starterArtboard(title: string): string {
  const safe = title
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${safe}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; padding: 32px; font: 15px/1.5 system-ui, sans-serif; }
  .board { display: grid; gap: 16px; max-width: 960px; }
  .card { border: 1px solid #d4d4d8; border-radius: 12px; padding: 20px; }
</style>
</head>
<body>
<main class="board">
  <h1>${safe}</h1>
  <section class="card">Replace this card with the first screen.</section>
</main>
</body>
</html>
`;
}

function readNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Reads a comments.json payload defensively; a corrupt file yields no comments. */
export function parseComments(value: unknown): ArtboardComment[] {
  const list: unknown[] = Array.isArray(value)
    ? value
    : value && typeof value === "object" && "comments" in value
      ? Array.isArray(value.comments)
        ? value.comments
        : []
      : [];
  const out: ArtboardComment[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    if (!("note" in raw) || typeof raw.note !== "string") continue;
    if (!("name" in raw) || typeof raw.name !== "string") continue;
    const rect =
      "rect" in raw && raw.rect && typeof raw.rect === "object"
        ? raw.rect
        : null;
    out.push({
      name: raw.name,
      selector: "selector" in raw ? readString(raw.selector) : "",
      label: "label" in raw ? readString(raw.label) : "",
      note: raw.note,
      rect: {
        x: rect && "x" in rect ? readNumber(rect.x) : 0,
        y: rect && "y" in rect ? readNumber(rect.y) : 0,
        width: rect && "width" in rect ? readNumber(rect.width) : 0,
        height: rect && "height" in rect ? readNumber(rect.height) : 0,
      },
      at: "at" in raw ? readNumber(raw.at) : 0,
    });
  }
  return out;
}

/** Keeps the comment log bounded, most-recent last. */
export function appendComment(
  existing: readonly ArtboardComment[],
  next: ArtboardComment,
  limit = 100,
): ArtboardComment[] {
  const merged = [...existing, next];
  return merged.length > limit ? merged.slice(merged.length - limit) : merged;
}
