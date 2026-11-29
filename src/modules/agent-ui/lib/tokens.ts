/** A partially typed `@` mention. `start` is the index of the `@` character. */
export type AtToken = { query: string; start: number };

/**
 * Detect an `@` mention ending at the caret. The `@` must start the input or
 * follow whitespace, and no whitespace may appear between it and the caret.
 * Shared by both agent composers so the behavior cannot drift.
 */
export function detectAtToken(value: string, caret: number): AtToken | null {
  const uptoCaret = value.slice(0, caret);
  const at = uptoCaret.lastIndexOf("@");
  if (at === -1) return null;
  const before = uptoCaret[at - 1];
  if (before !== undefined && !/\s/.test(before)) return null;
  const query = uptoCaret.slice(at + 1);
  if (/\s/.test(query)) return null;
  return { query, start: at };
}

/** The `@…` token under the caret, replaced by a mention chip. */
export function replaceAtToken(
  value: string,
  token: AtToken,
  mention: string,
): { value: string; caret: number } {
  const end = token.start + 1 + token.query.length;
  const next = `${value.slice(0, token.start)}@${mention} ${value.slice(end)}`;
  return { value: next, caret: token.start + 1 + mention.length + 1 };
}

/** A partially typed `/command`. `start` is the index of the `/` character. */
export type SlashToken = { query: string; start: number };

/**
 * Detect a `/command` token ending at the caret. The slash must start the input
 * or follow whitespace, so a path like `src/a.ts` never opens the command list,
 * while `/cmd` typed mid-prompt or after a mention does.
 */
export function detectSlashToken(
  value: string,
  caret: number,
): SlashToken | null {
  const uptoCaret = value.slice(0, caret);
  const slash = uptoCaret.lastIndexOf("/");
  if (slash === -1) return null;
  const before = uptoCaret[slash - 1];
  if (before !== undefined && !/\s/.test(before)) return null;
  const query = uptoCaret.slice(slash + 1);
  if (/\s/.test(query)) return null;
  return { query, start: slash };
}

/** Replace the `/…` token under the caret with the chosen command. */
export function replaceSlashToken(
  value: string,
  token: SlashToken,
  command: string,
): { value: string; caret: number } {
  const end = token.start + 1 + token.query.length;
  const next = `${value.slice(0, token.start)}/${command} ${value.slice(end)}`;
  return { value: next, caret: token.start + command.length + 2 };
}

/** Whether a prompt contains a slash command anywhere, not just at the caret. */
export function hasSlashCommand(value: string): boolean {
  return /(^|\s)\/[a-z0-9][\w:-]*/i.test(value);
}
