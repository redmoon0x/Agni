export type SearchHit = {
  /** Stable item id the match lives in. */
  id: string;
  /** Character offset of the match inside that item's text. */
  index: number;
  length: number;
};

export type SearchDocument = { id: string; text: string };

/**
 * Find every case-insensitive match across a thread's text, in document order.
 *
 * Kept pure and offset-based so the renderer can highlight without re-parsing
 * Markdown: it only needs to wrap ranges in the plain text it already has.
 * Overlapping matches (`aa` in `aaa`) advance by one so a match is never skipped.
 */
export function findMatches(
  documents: readonly SearchDocument[],
  query: string,
): SearchHit[] {
  const needle = query.trim();
  if (needle.length === 0) return [];
  const haystackQuery = needle.toLowerCase();
  const hits: SearchHit[] = [];
  for (const doc of documents) {
    const haystack = doc.text.toLowerCase();
    if (haystack.length === 0) continue;
    let from = 0;
    while (from <= haystack.length - haystackQuery.length) {
      const index = haystack.indexOf(haystackQuery, from);
      if (index === -1) break;
      hits.push({ id: doc.id, index, length: needle.length });
      from = index + 1;
    }
  }
  return hits;
}

/** Total matches per document id, for a "3 of 12" counter. */
export function countMatches(hits: readonly SearchHit[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const hit of hits) {
    counts.set(hit.id, (counts.get(hit.id) ?? 0) + 1);
  }
  return counts;
}

/** Step through hits, wrapping at both ends so repeated presses keep cycling.
 *  Returns -1 only when there is nothing to step through. */
export function stepMatch(
  current: number,
  total: number,
  direction: 1 | -1,
): number {
  if (total <= 0) return -1;
  if (current < 0) return direction === 1 ? 0 : total - 1;
  return (current + direction + total) % total;
}

/** Split text into alternating plain and matched ranges for rendering. */
export function splitOnMatch(
  text: string,
  start: number,
  length: number,
): { before: string; match: string; after: string } {
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(from + Math.max(0, length), text.length));
  return {
    before: text.slice(0, from),
    match: text.slice(from, to),
    after: text.slice(to),
  };
}
