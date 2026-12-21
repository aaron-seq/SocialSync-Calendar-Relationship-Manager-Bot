import { describe, it, expect } from 'vitest';
import { addTags, collectTags, normalizeTags, MAX_TAGS, MAX_TAG_LENGTH } from '@/utils/tags';

describe('normalizeTags', () => {
  it('trims, lowercases, collapses spaces, drops empties and dedupes in order', () => {
    expect(normalizeTags(['  Work ', 'climbing', 'WORK', '', '   ', 'Book  Club'])).toEqual(['work', 'climbing', 'book club']);
  });

  it(`drops tags longer than ${MAX_TAG_LENGTH} characters`, () => {
    const ok = 'a'.repeat(MAX_TAG_LENGTH);
    expect(normalizeTags([ok, 'b'.repeat(MAX_TAG_LENGTH + 1)])).toEqual([ok]);
  });

  it(`keeps at most ${MAX_TAGS} tags`, () => {
    const many = Array.from({ length: 25 }, (_, i) => `t${i}`);
    const result = normalizeTags(many);
    expect(result).toHaveLength(MAX_TAGS);
    expect(result[19]).toBe('t19');
  });

  it('handles missing input', () => {
    expect(normalizeTags(undefined)).toEqual([]);
  });
});

describe('addTags', () => {
  it('splits on commas and merges into the current tags', () => {
    expect(addTags(['work'], 'Climbing, work ,  family')).toEqual({ tags: ['work', 'climbing', 'family'], tooLong: [], overLimit: false });
  });

  it('reports tags that were too long or over the limit', () => {
    const current = Array.from({ length: MAX_TAGS - 1 }, (_, i) => `t${i}`);
    const long = 'x'.repeat(MAX_TAG_LENGTH + 1);
    const result = addTags(current, `last, ${long}, extra`);
    expect(result.tags).toHaveLength(MAX_TAGS);
    expect(result.tags[result.tags.length - 1]).toBe('last');
    expect(result.tooLong).toEqual([long]);
    expect(result.overLimit).toBe(true);
  });
});

describe('collectTags', () => {
  it('lists every tag in use once, sorted', () => {
    expect(collectTags([{ tags: ['work', 'climbing'] }, { tags: undefined }, { tags: ['climbing', 'family'] }]))
      .toEqual(['climbing', 'family', 'work']);
  });
});
