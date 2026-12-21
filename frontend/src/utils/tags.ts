/**
 * Contact tags: normalisation and bounds. Pure, no I/O.
 *
 * Tags are trimmed, lowercased, inner whitespace collapsed, de-duplicated,
 * at most MAX_TAG_LENGTH characters each and at most MAX_TAGS per contact.
 * The bounds are client-side only for now (no database CHECK yet).
 */

export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 32;

function clean(tag: string): string {
  return tag.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeTags(tags: readonly string[] | undefined | null): string[] {
  const result: string[] = [];
  for (const raw of tags ?? []) {
    const tag = clean(raw);
    if (!tag || tag.length > MAX_TAG_LENGTH || result.includes(tag)) continue;
    if (result.length >= MAX_TAGS) break;
    result.push(tag);
  }
  return result;
}

/** Adds comma-separated input to the current tags and reports what was refused. */
export function addTags(current: readonly string[], input: string): {
  tags: string[];
  tooLong: string[];
  overLimit: boolean;
} {
  const tags = normalizeTags(current);
  const tooLong: string[] = [];
  let overLimit = false;

  for (const raw of input.split(',')) {
    const tag = clean(raw);
    if (!tag || tags.includes(tag)) continue;
    if (tag.length > MAX_TAG_LENGTH) {
      tooLong.push(tag);
    } else if (tags.length >= MAX_TAGS) {
      overLimit = true;
    } else {
      tags.push(tag);
    }
  }
  return { tags, tooLong, overLimit };
}

/** Every tag in use across contacts, once each, sorted. */
export function collectTags(contacts: readonly { tags?: string[] }[]): string[] {
  const all = new Set<string>();
  for (const contact of contacts) {
    for (const tag of contact.tags ?? []) all.add(tag);
  }
  return [...all].sort((a, b) => a.localeCompare(b));
}
