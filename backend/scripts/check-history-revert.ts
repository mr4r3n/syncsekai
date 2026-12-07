/**
 * Check which tracker answers keep a history row from being deleted when it is reverted.
 *
 *     npx ts-node -T scripts/check-history-revert.ts
 *
 * Runs the REAL HistoryService.deleteAndRevert and MalService.deleteListEntry with an in-memory
 * Prisma and the trackers faked; it touches neither the database nor the network.
 * - A tracker this row never reached (failed or skipped) cannot keep the row: before, a MAL
 *   entry that was never there (404) or a MAL link with an expired token (401) left the row
 *   in the history even though AniList had already taken it back.
 * - A tracker it did reach still blocks it, with an error the page shows.
 * - A MAL entry that is already gone (404) counts as taken back.
 */
import assert from 'node:assert/strict';
import axios from 'axios';
import { Logger } from '@nestjs/common';
import { HistoryService } from '../src/modules/history/history.service';
import { MalService } from '../src/modules/mal/mal.service';

Logger.overrideLogger(false);

// --- HistoryService with faked trackers ---
let rows: any[] = [];
const prisma: any = {
  scrobbleHistory: {
    // The row itself first, then "the highest episode left": none.
    findFirst: async ({ where }: any) => (where.id && !where.id.not ? rows.find((r) => r.id === where.id) ?? null : null),
    delete: async ({ where }: any) => {
      rows = rows.filter((r) => r.id !== where.id);
    },
  },
  titleMapping: { findFirst: async () => ({ anilistMediaId: 10, malMediaId: 20, kitsuMediaId: null }) },
  auditLog: { create: async () => ({}) },
};
const row = (malStatus: string, anilistStatus = 'SUCCESS') => ({
  id: 'h1', userId: 'u1', showTitle: 'Show', seasonNumber: 1, episodeNumber: 1, anilistStatus, malStatus, kitsuStatus: 'SKIPPED',
});
let malAnswer: any;
const anilist: any = { deleteMediaListEntry: async () => ({ success: true }) };
const mal: any = { deleteListEntry: async () => malAnswer };
const history = new HistoryService(prisma, anilist, mal, {} as any, {} as any);

async function main() {
  malAnswer = { success: false, error: 'Request failed with status code 401' };

  rows = [row('FAILED')];
  await history.deleteAndRevert('u1', 'h1');
  assert.equal(rows.length, 0, 'MAL never got it (failed): its 401 does not keep the row');

  rows = [row('SKIPPED')];
  await history.deleteAndRevert('u1', 'h1');
  assert.equal(rows.length, 0, 'MAL skipped: does not keep the row either');

  rows = [row('SUCCESS')];
  await assert.rejects(history.deleteAndRevert('u1', 'h1'), { status: 502 });
  assert.equal(rows.length, 1, 'MAL did get it and still has it: the row stays, and the page is told');

  malAnswer = { success: true };
  rows = [row('SUCCESS')];
  await history.deleteAndRevert('u1', 'h1');
  assert.equal(rows.length, 0, 'everything taken back: the row goes');

  // --- MalService: an entry that is not on the list is already taken back ---
  const connection = { isConnected: true, encryptedAccessToken: 'x' };
  const malService = new MalService({ animeConnection: { findUnique: async () => connection } } as any, { decrypt: () => 'token' } as any, {} as any);
  const fail = (status: number) => {
    (axios as any).delete = async () => {
      throw Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } });
    };
  };
  fail(404);
  assert.deepEqual(await malService.deleteListEntry('u1', 20), { success: true }, 'not on the list (404): nothing left to delete');
  fail(401);
  assert.equal((await malService.deleteListEntry('u1', 20)).success, false, 'a rejected token is still a failure');
  fail(500);
  assert.equal((await malService.deleteListEntry('u1', 20)).success, false, 'a MAL outage is still a failure');

  console.log('OK: a tracker the row never reached cannot keep it; one it did reach still does; a missing MAL entry is done');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
