export const BTW_CAP_BYTES = 24 * 1024;

/** `/btw <question>` as a whole prompt. Null when it is not that command. */
export function parseBtwCommand(text: string): { question: string } | null {
  const match = /^\/btw(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!match) return null;
  return { question: (match[1] ?? "").trim() };
}

type ContextMessage = { role: string; text: string };

/**
 * The visible tail of the main thread, for a side question. Newest text wins
 * when the budget is tight, and the block says so rather than pretending it is
 * complete. Thoughts and empty messages carry no information for the side
 * thread, so they are dropped first.
 */
export function mainThreadContext(
  messages: readonly ContextMessage[],
  cap = BTW_CAP_BYTES,
): string {
  const lines = messages
    .filter(
      (message) =>
        message.text.trim().length > 0 &&
        (message.role === "user" || message.role === "agent"),
    )
    .map(
      (message) =>
        `${message.role === "user" ? "User" : "Agent"}: ${message.text.trim()}`,
    );
  if (lines.length === 0) return "";

  let truncated = false;
  let size = 0;
  const kept: string[] = [];
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    const cost = line.length + 1;
    if (size + cost > cap) {
      truncated = true;
      break;
    }
    kept.push(line);
    size += cost;
  }
  kept.reverse();

  const head = truncated
    ? "Main thread context (older messages left out to stay within budget):"
    : "Main thread context:";
  return [head, ...kept].join("\n");
}

/** The prompt a side thread receives: the question, then bounded context. */
export function btwPrompt(question: string, context: string): string {
  const trimmed = question.trim();
  if (!context) return trimmed;
  return `${trimmed}\n\n${context}`;
}

/** Short title for the side tab. */
export function btwTitle(question: string): string {
  const flat = question.replace(/\s+/g, " ").trim();
  return `BTW: ${flat.length > 40 ? `${flat.slice(0, 40)}...` : flat}`;
}
