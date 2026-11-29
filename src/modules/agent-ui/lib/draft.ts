const STORAGE_PREFIX = "agni.draft.";
/** A draft is a paste-too-far if it grows past this; matches the paste guard. */
export const DRAFT_MAX_CHARS = 200_000;

function storageKey(sessionKey: string): string {
  return `${STORAGE_PREFIX}${sessionKey}`;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Save the unsent composer text for a session, so switching threads or
 * reloading the window does not lose it.
 *
 * Deliberately plain text and unencrypted: a draft can contain anything the user
 * typed, including something they should not have pasted. It is local only and
 * capped, and an empty draft removes the entry instead of storing a blank.
 */
export function writeDraft(sessionKey: string, text: string): void {
  const store = storage();
  if (!store) return;
  const trimmed =
    text.length > DRAFT_MAX_CHARS ? text.slice(0, DRAFT_MAX_CHARS) : text;
  try {
    if (trimmed.trim().length === 0) store.removeItem(storageKey(sessionKey));
    else store.setItem(storageKey(sessionKey), trimmed);
  } catch {
    /* quota or disabled storage: drafts are best effort */
  }
}

export function readDraft(sessionKey: string): string {
  const store = storage();
  if (!store) return "";
  try {
    return store.getItem(storageKey(sessionKey)) ?? "";
  } catch {
    return "";
  }
}

export function clearDraft(sessionKey: string): void {
  storage()?.removeItem(storageKey(sessionKey));
}

/**
 * Total characters across every saved draft. Used only to explain storage use;
 * nothing prunes on it, because deleting a user's unsent text silently is worse
 * than using a few hundred kilobytes.
 */
export function draftStorageUsage(): { drafts: number; chars: number } {
  const store = storage();
  if (!store) return { drafts: 0, chars: 0 };
  let drafts = 0;
  let chars = 0;
  try {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (!key?.startsWith(STORAGE_PREFIX)) continue;
      drafts += 1;
      chars += store.getItem(key)?.length ?? 0;
    }
  } catch {
    /* ignore */
  }
  return { drafts, chars };
}
