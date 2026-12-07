/**
 * Check the episode ranges of a mapping (one server season split into several anime).
 *
 *     npx ts-node -T scripts/check-episode-ranges.ts
 *
 * A wrong rule is silent: the second cour's episodes would mark progress on the first anime.
 * The range filter is run here against an in-memory list with the same meaning as the Prisma
 * where (start <= ep, no end or end >= ep, latest start first).
 */
import assert from 'node:assert/strict';
import { episodeRangeWhere, parseEpisodeRange, trackerEpisode } from '../src/modules/mappings/episode-range';

// parseEpisodeRange
assert.deepEqual(parseEpisodeRange(undefined, undefined), { episodeStart: 1, episodeEnd: null }, 'nothing sent = the whole season');
assert.deepEqual(parseEpisodeRange('', ''), { episodeStart: 1, episodeEnd: null }, 'empty inputs = the whole season');
assert.deepEqual(parseEpisodeRange(13, null), { episodeStart: 13, episodeEnd: null });
assert.deepEqual(parseEpisodeRange('1', '12'), { episodeStart: 1, episodeEnd: 12 });
assert.equal(typeof parseEpisodeRange(0, null), 'string', 'episode 0 is refused');
assert.equal(typeof parseEpisodeRange(1.5, null), 'string', 'a fraction is refused');
assert.equal(typeof parseEpisodeRange(13, 12), 'string', 'an end before the start is refused');
assert.equal(typeof parseEpisodeRange('abc', null), 'string', 'text is refused');

// trackerEpisode
assert.equal(trackerEpisode(5, null), 5, 'no mapping: the episode as it is');
assert.equal(trackerEpisode(5, { episodeStart: 1 }), 5, 'a whole-season mapping does not shift');
assert.equal(trackerEpisode(13, { episodeStart: 13 }), 1, 'the first episode of the range is episode 1');
assert.equal(trackerEpisode(24, { episodeStart: 13 }), 12);
assert.equal(trackerEpisode(3, {}), 3, 'a row without the column (old fake) does not shift');

// episodeRangeWhere, evaluated like Postgres would
const matches = (m: { episodeStart: number; episodeEnd: number | null }, ep: number) => {
  const w: any = episodeRangeWhere(ep);
  return m.episodeStart <= w.episodeStart.lte && w.OR.some((o: any) =>
    o.episodeEnd === null ? m.episodeEnd === null : m.episodeEnd !== null && m.episodeEnd >= o.episodeEnd.gte);
};
const pick = (ms: { id: string; episodeStart: number; episodeEnd: number | null }[], ep: number) =>
  ms.filter((m) => matches(m, ep)).sort((a, b) => b.episodeStart - a.episodeStart)[0]?.id ?? null;

const split = [
  { id: 'cour1', episodeStart: 1, episodeEnd: 12 },
  { id: 'cour2', episodeStart: 13, episodeEnd: null },
];
assert.equal(pick(split, 1), 'cour1');
assert.equal(pick(split, 12), 'cour1');
assert.equal(pick(split, 13), 'cour2');
assert.equal(pick(split, 30), 'cour2', 'an open range takes every later episode');

const gap = [{ id: 'cour1', episodeStart: 1, episodeEnd: 12 }];
assert.equal(pick(gap, 13), null, 'outside every range: no mapping (the pipeline then holds the sync)');

const overlap = [
  { id: 'whole', episodeStart: 1, episodeEnd: null },
  { id: 'second', episodeStart: 13, episodeEnd: null },
];
assert.equal(pick(overlap, 5), 'whole');
assert.equal(pick(overlap, 14), 'second', 'overlapping ranges: the one starting last wins');

console.log('OK: episode ranges pick the right mapping and episode.');
