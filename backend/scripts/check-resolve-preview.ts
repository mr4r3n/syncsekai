/**
 * Check the title tester (GET /api/mappings/resolve) follows the pipeline's order and writes nothing.
 *
 *     npx ts-node -T scripts/check-resolve-preview.ts
 */
import assert from 'node:assert/strict';
import { MappingsService } from '../src/modules/mappings/mappings.service';

type Row = { id: string; userId: string; plexTitle: string; plexSeason: number; episodeStart: number; episodeEnd: number | null; isGlobal: boolean; isApproved: boolean; anilistMediaId: number; anilistTitle: string; malMediaId: null };
const row = (p: Partial<Row>): Row => ({ id: 'r', userId: 'u1', plexTitle: 'Show', plexSeason: 1, episodeStart: 1, episodeEnd: null, isGlobal: false, isApproved: true, anilistMediaId: 1, anilistTitle: 'A', malMediaId: null, ...p });

function build(rows: Row[], opts: { consensus?: any; search?: any[]; autoApprove?: boolean } = {}) {
  const writes: string[] = [];
  const matches = (r: Row, w: any) =>
    (w.userId === undefined || r.userId === w.userId) &&
    (w.isGlobal === undefined || r.isGlobal === w.isGlobal) &&
    r.plexTitle.toLowerCase() === w.plexTitle.equals.toLowerCase() &&
    r.plexSeason === w.plexSeason &&
    (!w.episodeStart || (r.episodeStart <= w.episodeStart.lte &&
      (r.episodeEnd === null || r.episodeEnd >= w.OR[1].episodeEnd.gte)));
  const prisma: any = {
    titleMapping: {
      findFirst: async ({ where }: any) => rows.filter((r) => matches(r, where)).sort((a, b) => b.episodeStart - a.episodeStart)[0] ?? null,
      create: async () => { writes.push('create'); },
    },
    userSettings: { findUnique: async () => ({ autoApproveMappings: opts.autoApprove ?? true }) },
  };
  const anilist: any = { searchAnime: async () => opts.search ?? [] };
  const community: any = { findConsensus: async () => opts.consensus ?? null };
  return { svc: new MappingsService(prisma, anilist, {} as any, community), writes };
}

(async () => {
  // The user's own range wins and shifts the episode.
  let { svc, writes } = build([row({ id: 'c2', episodeStart: 13, anilistMediaId: 2 }), row({ isGlobal: true, userId: 'x', anilistMediaId: 9 })]);
  let r: any = await svc.resolvePreview('u1', 'show', '1', '14');
  assert.equal(r.via, 'USER'); assert.equal(r.anilistMediaId, 2); assert.equal(r.trackerEpisode, 2);

  // A split season with no range for the episode is held, even if a global mapping exists.
  ({ svc } = build([row({ episodeEnd: 12 }), row({ isGlobal: true, userId: 'x' })]));
  r = await svc.resolvePreview('u1', 'Show', 1, 13);
  assert.equal(r.via, 'OUT_OF_RANGE'); assert.equal(r.held, true);

  // Another user's private mapping is not used; the global one is.
  ({ svc } = build([row({ userId: 'other', anilistMediaId: 5 }), row({ userId: 'x', isGlobal: true, anilistMediaId: 9 })]));
  r = await svc.resolvePreview('u1', 'Show', 1, 1);
  assert.equal(r.via, 'GLOBAL'); assert.equal(r.anilistMediaId, 9);

  // Community before search; pending when the user approves by hand.
  ({ svc } = build([], { consensus: { anilistMediaId: 7, anilistTitle: 'C', malMediaId: null }, search: [{ id: 8 }], autoApprove: false }));
  r = await svc.resolvePreview('u1', 'Show', 1, 1);
  assert.equal(r.via, 'COMMUNITY'); assert.equal(r.anilistMediaId, 7); assert.equal(r.held, true);

  // Search top match, and nothing is written.
  ({ svc, writes } = build([], { search: [{ id: 8, title: { english: 'E' }, idMal: 3 }, { id: 99 }] }));
  r = await svc.resolvePreview('u1', 'Show', '', '');
  assert.equal(r.via, 'SEARCH'); assert.equal(r.anilistMediaId, 8); assert.equal(r.anilistTitle, 'E'); assert.equal(r.held, false);
  assert.deepEqual(writes, [], 'the tester never creates a mapping');

  ({ svc } = build([]));
  assert.equal((await svc.resolvePreview('u1', 'Nothing', 1, 1)).via, 'NONE');

  for (const bad of [['', 1, 1], ['  ', 1, 1], ['Show', 0, 1], ['Show', 1, 1.5], ['Show', 'x', 1]] as const) {
    await assert.rejects(svc.resolvePreview('u1', bad[0], bad[1], bad[2]), Error, `refused: ${JSON.stringify(bad)}`);
  }
  console.log('OK: the title tester follows the pipeline order and writes nothing.');
})().catch((e) => { console.error(e); process.exit(1); });
