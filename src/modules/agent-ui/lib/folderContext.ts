export type FolderContextEntry = { path: string; dir: boolean };

/** Line budget for one folder tree, matching PandaCode's orientation block. */
export const FOLDER_CONTEXT_MAX_LINES = 240;

const FOLDER_OPEN = /<agni-folder path="([^"]*)">\n/;
const FOLDER_BLOCK =
  /<agni-folder path="([^"]*)">\n([\s\S]*?)\n<\/agni-folder>/g;

type Node = { name: string; dir: boolean; children: Map<string, Node> };

function buildTree(entries: readonly FolderContextEntry[]): Node {
  const root: Node = { name: "", dir: true, children: new Map() };
  for (const entry of entries) {
    const parts = entry.path.replace(/\\/g, "/").split("/").filter(Boolean);
    if (parts.length === 0) continue;
    let node = root;
    for (let i = 0; i < parts.length; i += 1) {
      const name = parts[i];
      const isLeaf = i === parts.length - 1;
      let child = node.children.get(name);
      if (!child) {
        child = { name, dir: isLeaf ? entry.dir : true, children: new Map() };
        node.children.set(name, child);
      } else if (isLeaf) {
        child.dir = entry.dir;
      }
      node = child;
    }
  }
  return root;
}

function renderNode(
  node: Node,
  depth: number,
  lines: string[],
  maxLines: number,
): void {
  const children = [...node.children.values()].sort((a, b) => {
    if (a.dir !== b.dir) return a.dir ? -1 : 1;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });
  for (const child of children) {
    if (lines.length >= maxLines) return;
    lines.push(`${"  ".repeat(depth)}${child.name}${child.dir ? "/" : ""}`);
    if (child.dir && child.children.size > 0) {
      renderNode(child, depth + 1, lines, maxLines);
    }
  }
}

/**
 * A shallow, sorted tree line per entry, directories first. Bounded by lines so
 * a huge folder cannot crowd out the prompt.
 */
export function folderContextTree(
  entries: readonly FolderContextEntry[],
  maxLines = FOLDER_CONTEXT_MAX_LINES,
): string {
  const lines: string[] = [];
  renderNode(buildTree(entries), 0, lines, maxLines);
  return lines.join("\n");
}

/** The block appended to a prompt. Kept tag-shaped so the transcript can fold it away. */
export function folderContextBlock(
  root: string,
  entries: readonly FolderContextEntry[],
): string {
  const path = root.replace(/"/g, "").replace(/\\/g, "/");
  return `<agni-folder path="${path}">\n${folderContextTree(entries)}\n</agni-folder>`;
}

export type AttachedBlock = { path: string; body: string };

/**
 * Splits agent-visible context back out of a user message, so the transcript
 * reads as what the user said while the context stays one click away.
 */
export function splitAttachedContext(text: string): {
  text: string;
  blocks: AttachedBlock[];
} {
  const blocks: AttachedBlock[] = [];
  let spoken = text;
  for (const match of text.matchAll(FOLDER_BLOCK)) {
    blocks.push({ path: match[1], body: match[2] });
    spoken = spoken.replace(match[0], "");
  }
  return { text: spoken.trim(), blocks };
}

/** Rebuilds prompt text from a folded block, for edit-and-resend. */
export function folderBlockText(block: AttachedBlock): string {
  return `<agni-folder path="${block.path}">\n${block.body}\n</agni-folder>`;
}

/** Whether a prompt still carries a context block, used before appending. */
export function hasAttachedContext(text: string): boolean {
  return FOLDER_OPEN.test(text);
}
