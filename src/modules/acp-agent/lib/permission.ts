import type {
  AcpPermissionOption,
  AcpPermissionSubject,
} from "@/modules/acp-agent/types";
export type PermissionScope = "once" | "lasting" | "unknown";


function normalize(kind: string): string {
  return kind.trim().toLowerCase();
}

export function isRejectKind(kind: string): boolean {
  const k = normalize(kind);
  return k.includes("reject") || k.includes("deny") || k.includes("cancel");
}

/**
 * Whether an approve option grants once or stands for the session. ACP agents
 * name these `allow_once` / `allow_always`; some also send `lasting`,
 * `always_allow`, or camelCase. Anything unrecognized is `unknown` and must be
 * treated as not-safe-to-auto-grant.
 */
export function permissionScope(kind: string): PermissionScope {
  const k = normalize(kind);
  if (isRejectKind(k)) return "unknown";
  if (
    k.includes("always") ||
    k.includes("lasting") ||
    k.includes("persist") ||
    k.includes("session") ||
    k.includes("forever")
  ) {
    return "lasting";
  }
  if (k.includes("once") || k.includes("one_time") || k === "allow" || k === "approve") {
    return "once";
  }
  return "unknown";
}

/**
 * Only a one-time approve is safe to fire on the user's behalf. A lasting grant
 * outlives the turn (and, for a worker, the task), so it always needs an
 * explicit click on that specific option.
 */
export function isOneTimeAllow(kind: string): boolean {
  return !isRejectKind(kind) && permissionScope(kind) === "once";
}

/** The offered one-time allow, if any. Lasting grants never auto-approve. */
export function oneTimeAllow<T extends { kind: string }>(
  options: readonly T[],
): T | null {
  return options.find((option) => isOneTimeAllow(option.kind)) ?? null;
}

const READ_ONLY_TOOL_KINDS: Record<string, true> = {
  read: true,
  search: true,
  think: true,
  fetch: true,
};

/**
 * Whether a permission request only reads. Plan mode allows these and declines
 * everything else; an unknown subject is not assumed safe.
 */
export function isReadOnlyPermission(
  subject: AcpPermissionSubject | null,
): boolean {
  if (!subject || subject.type !== "tool_call") return false;
  return READ_ONLY_TOOL_KINDS[subject.toolCall.kind.trim().toLowerCase()] === true;
}

/** The option that declines a request, preferring a one-time reject. */
export function rejectOption(
  options: readonly AcpPermissionOption[],
): AcpPermissionOption | null {
  return (
    options.find((option) => normalize(option.kind) === "reject-once") ??
    options.find((option) => isRejectKind(option.kind)) ??
    null
  );
}
