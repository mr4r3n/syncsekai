/**
 * Check that watching a completed anime counts as a rewatch on every tracker,
 * and finishing it restores Completed with an incremented rewatch counter.
 *
 *     npx ts-node -T scripts/check-tracker-rewatch.ts
 *
 * Runs the REAL AniList, MyAnimeList and Kitsu services with the trackers'
 * HTTP responses faked (axios is replaced). It touches neither the database
 * nor the network.
 *
 * 1. Restarting a completed show (Ep 1): enters rewatch mode (AniList REPEATING,
 *    MAL is_rewatching=true, Kitsu reconsuming=true).
 * 2. Finishing the last episode during rewatch: marks Completed and increments
 *    the rewatch counter by 1 without leaving rewatch flags.
 * 3. Loose episodes PLAYED on a completed show (e.g. Ep 3 of 12): ignored without lowering
 *    progress or altering status (ponytail rule), but their rating still goes through, and a
 *    list edit or a history revert is never ignored (section 4).
 * 4. Single-episode movies (total=1): watching Ep 1 completes again with counter+1.
 */
import assert from 'node:assert/strict';
import axios from 'axios';
import { AnilistService } from '../src/modules/anilist/anilist.service';
import { MalService } from '../src/modules/mal/mal.service';
import { KitsuService } from '../src/modules/kitsu/kitsu.service';

let total: number | null = 13;
let anilistEntry: { id?: number; status?: string; progress?: number; repeat?: number } | null = null;
let malListStatus: { status?: string; is_rewatching?: boolean; num_episodes_watched?: number; num_times_rewatched?: number } | null = null;
let kitsuEntry: { status?: string; progress?: number; reconsuming?: boolean; reconsumeCount?: number } | null = null;

const calls: Array<{ method: string; url: string; body: any }> = [];
const ax = axios as any;

ax.post = async (url: string, body: any) => {
  calls.push({ method: 'post', url, body });
  if (url.includes('anilist')) {
    if (body.query?.includes('query')) {
      return { data: { data: { MediaList: anilistEntry, Media: { episodes: total } } } };
    }
    return {
      data: {
        data: {
          SaveMediaListEntry: {
            progress: body.variables.progress,
            status: body.variables.status,
            repeat: body.variables.repeat,
            media: { episodes: total },
          },
        },
      },
    };
  }
  return { data: {} };
};

ax.put = async (url: string, body: any) => {
  calls.push({ method: 'put', url, body: Object.fromEntries(new URLSearchParams(body)) });
  return { data: {} };
};

ax.patch = async (url: string, body: any) => {
  calls.push({ method: 'patch', url, body });
  return { data: {} };
};

ax.get = async (url: string) => {
  calls.push({ method: 'get', url, body: null });
  if (url.includes('myanimelist')) {
    return { data: { num_episodes: total ?? 0, my_list_status: malListStatus } };
  }
  if (url.includes('/library-entries')) {
    return {
      data: {
        data: kitsuEntry ? [{ id: '77', attributes: kitsuEntry }] : [],
        included: [{ attributes: { episodeCount: total } }],
      },
    };
  }
  return { data: {} };
};

const prisma: any = {
  animeConnection: { findUnique: async () => ({ isConnected: true, encryptedAccessToken: 'x', remoteUserId: '5' }) },
};
const enc: any = { decrypt: () => 'token' };

const anilist = new AnilistService(prisma, enc, {} as any);
const mal = new MalService(prisma, enc, {} as any);
const kitsu = new KitsuService(prisma, enc, {} as any);

async function main() {
  // =========================================================================
  // 1. AniList
  // =========================================================================
  total = 13;

  // Case 1A: Starting rewatch on Ep. 1 of completed 13-ep show
  anilistEntry = { id: 101, status: 'COMPLETED', progress: 13, repeat: 0 };
  calls.length = 0;
  const entry1 = await anilist.getMediaListEntry('u', 1);
  assert.equal(entry1?.status, 'COMPLETED');
  await anilist.updateProgress('u', 1, 1, 'REPEATING');
  const alPost1 = calls.filter((c) => c.method === 'post' && c.body.query?.includes('mutation'));
  assert.equal(alPost1.length, 1);
  assert.equal(alPost1[0].body.variables.status, 'REPEATING', 'AniList: Ep 1 restarts as REPEATING');
  assert.equal(alPost1[0].body.variables.progress, 1);

  // Case 1B: Finishing rewatch on Ep. 13 of 13 while REPEATING -> ends COMPLETED with repeat=1
  anilistEntry = { id: 101, status: 'REPEATING', progress: 12, repeat: 0 };
  calls.length = 0;
  await anilist.updateProgress('u', 1, 13, 'REPEATING');
  const alPost13 = calls.filter((c) => c.method === 'post' && c.body.query?.includes('mutation'));
  assert.equal(alPost13.length, 2, 'AniList: saves REPEATING, then promotes to COMPLETED');
  assert.equal(alPost13[0].body.variables.status, 'REPEATING');
  assert.equal(alPost13[1].body.variables.status, 'COMPLETED');
  assert.equal(alPost13[1].body.variables.repeat, 1, 'AniList: repeat counter incremented to 1');

  // Case 1C: Ep 1 of a completed single-episode movie (1/1)
  total = 1;
  anilistEntry = { id: 102, status: 'COMPLETED', progress: 1, repeat: 0 };
  calls.length = 0;
  await anilist.updateProgress('u', 2, 1, 'COMPLETED', undefined, 1);
  const alMovie = calls.filter((c) => c.method === 'post' && c.body.query?.includes('mutation'));
  assert.equal(alMovie.length, 1);
  assert.equal(alMovie[0].body.variables.status, 'COMPLETED');
  assert.equal(alMovie[0].body.variables.repeat, 1, 'AniList: movie completes again with repeat=1');

  // =========================================================================
  // 2. MyAnimeList
  // =========================================================================
  total = 13;

  // Case 2A: Ep 1 of a completed show -> is_rewatching=true
  malListStatus = { status: 'completed', num_episodes_watched: 13, num_times_rewatched: 0, is_rewatching: false };
  calls.length = 0;
  await mal.updateProgress('u', 20, 1);
  const malPut1 = calls.filter((c) => c.method === 'put');
  assert.equal(malPut1.length, 1);
  assert.equal(malPut1[0].body.status, 'watching');
  assert.equal(malPut1[0].body.is_rewatching, 'true');
  assert.equal(malPut1[0].body.num_watched_episodes, '1', 'MAL: Ep 1 triggers is_rewatching=true');

  // Case 2B: Ep 13 (last ep) during rewatch -> status=completed, is_rewatching=false, num_times_rewatched=1
  malListStatus = { status: 'watching', num_episodes_watched: 12, num_times_rewatched: 0, is_rewatching: true };
  calls.length = 0;
  await mal.updateProgress('u', 20, 13);
  const malPut13 = calls.filter((c) => c.method === 'put');
  assert.equal(malPut13.length, 1);
  assert.equal(malPut13[0].body.status, 'completed');
  assert.equal(malPut13[0].body.is_rewatching, 'false');
  assert.equal(malPut13[0].body.num_times_rewatched, '1', 'MAL: last ep finishes rewatch with counter=1');

  // Case 2C: Loose Ep 3 of a completed show -> no PUT sent, untouched
  malListStatus = { status: 'completed', num_episodes_watched: 13, num_times_rewatched: 0, is_rewatching: false };
  calls.length = 0;
  const malResLoose = await mal.updateProgress('u', 20, 3, 'watching', undefined, 'scrobble');
  assert.equal(malResLoose.success, true);
  const malPutLoose = calls.filter((c) => c.method === 'put');
  assert.equal(malPutLoose.length, 0, 'MAL: loose episode on completed show sends no PUT');

  // Case 2D: Ep 1 of completed 1-ep movie -> completed with num_times_rewatched=1
  total = 1;
  malListStatus = { status: 'completed', num_episodes_watched: 1, num_times_rewatched: 0, is_rewatching: false };
  calls.length = 0;
  await mal.updateProgress('u', 21, 1);
  const malPutMovie = calls.filter((c) => c.method === 'put');
  assert.equal(malPutMovie.length, 1);
  assert.equal(malPutMovie[0].body.status, 'completed');
  assert.equal(malPutMovie[0].body.is_rewatching, 'false');
  assert.equal(malPutMovie[0].body.num_times_rewatched, '1', 'MAL: movie rewatch completes with counter=1');

  // =========================================================================
  // 3. Kitsu
  // =========================================================================
  total = 13;

  // Case 3A: Ep 1 of a completed show -> status=current, reconsuming=true, progress=1
  kitsuEntry = { status: 'completed', progress: 13, reconsuming: false, reconsumeCount: 0 };
  calls.length = 0;
  await kitsu.updateProgress('u', 30, 1);
  const kitsuPatch1 = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuPatch1.length, 1);
  assert.equal(kitsuPatch1[0].body.data.attributes.status, 'current');
  assert.equal(kitsuPatch1[0].body.data.attributes.reconsuming, true);
  assert.equal(kitsuPatch1[0].body.data.attributes.progress, 1, 'Kitsu: Ep 1 triggers reconsuming=true at ep 1');

  // Case 3B: Ep 13 (last ep) during rewatch -> status=completed, reconsuming=false, reconsumeCount=1
  kitsuEntry = { status: 'current', progress: 12, reconsuming: true, reconsumeCount: 0 };
  calls.length = 0;
  await kitsu.updateProgress('u', 30, 13);
  const kitsuPatch13 = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuPatch13.length, 1);
  assert.equal(kitsuPatch13[0].body.data.attributes.status, 'completed');
  assert.equal(kitsuPatch13[0].body.data.attributes.reconsuming, false);
  assert.equal(kitsuPatch13[0].body.data.attributes.reconsumeCount, 1, 'Kitsu: last ep finishes rewatch with counter=1');

  // Case 3C: Loose Ep 3 of completed show -> no PATCH sent, untouched
  kitsuEntry = { status: 'completed', progress: 13, reconsuming: false, reconsumeCount: 0 };
  calls.length = 0;
  const kitsuResLoose = await kitsu.updateProgress('u', 30, 3, 'current', undefined, false, 'scrobble');
  assert.equal(kitsuResLoose.success, true);
  const kitsuPatchLoose = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuPatchLoose.length, 0, 'Kitsu: loose episode on completed show sends no PATCH');

  // Case 3D: Ep 1 of completed 1-ep movie -> completed with reconsumeCount=1
  total = 1;
  kitsuEntry = { status: 'completed', progress: 1, reconsuming: false, reconsumeCount: 0 };
  calls.length = 0;
  await kitsu.updateProgress('u', 31, 1);
  const kitsuPatchMovie = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuPatchMovie.length, 1);
  assert.equal(kitsuPatchMovie[0].body.data.attributes.status, 'completed');
  assert.equal(kitsuPatchMovie[0].body.data.attributes.reconsuming, false);
  assert.equal(kitsuPatchMovie[0].body.data.attributes.reconsumeCount, 1, 'Kitsu: movie rewatch completes with counter=1');

  // =========================================================================
  // 4. What the rewatch rules must NOT swallow (review of 21-22 Oct 2026)
  //    A loose episode is ignored only when it is a PLAY. A rating that comes with it, a list edit
  //    from the catalog and the history taking the last episode back are all saved as asked.
  // =========================================================================
  total = 13;

  // 4A: MAL, a played loose episode with a rating: only the rating is sent
  malListStatus = { status: 'completed', num_episodes_watched: 13, num_times_rewatched: 0, is_rewatching: false };
  calls.length = 0;
  await mal.updateProgress('u', 20, 3, 'watching', 9, 'scrobble');
  const malRated = calls.filter((c) => c.method === 'put');
  assert.equal(malRated.length, 1, 'MAL: the rating of a loose episode is not dropped');
  assert.deepEqual(malRated[0].body, { score: '9' }, 'MAL: and it changes neither progress nor status');

  // 4B: MAL, the user edits the list by hand (catalog): saved as sent, also the rating of a finished anime
  calls.length = 0;
  await mal.updateProgress('u', 20, 3, 'watching', undefined, 'edit');
  const malEdit = calls.filter((c) => c.method === 'put');
  assert.equal(malEdit.length, 1, 'MAL: a manual edit of a completed anime is not ignored');
  assert.equal(malEdit[0].body.num_watched_episodes, '3');
  calls.length = 0;
  await mal.updateProgress('u', 20, 13, 'watching', 8, 'edit');
  const malRate13 = calls.filter((c) => c.method === 'put');
  assert.equal(malRate13.length, 1, 'MAL: rating a completed anime from the catalog is saved');
  assert.equal(malRate13[0].body.status, 'completed', 'MAL: and it stays completed');
  assert.equal(malRate13[0].body.score, '8');

  // 4C: MAL, the history takes episode 13 back: a real revert, not a loose episode
  calls.length = 0;
  await mal.updateProgress('u', 20, 12, 'watching', undefined, 'revert');
  const malRevert = calls.filter((c) => c.method === 'put');
  assert.equal(malRevert.length, 1, 'MAL: reverting the last episode of a completed anime reaches MyAnimeList');
  assert.equal(malRevert[0].body.status, 'watching');
  assert.equal(malRevert[0].body.num_watched_episodes, '12');
  assert.equal(malRevert[0].body.is_rewatching, undefined, 'MAL: a revert never starts a rewatch');

  // 4C2: taking the history back down to episode 1 is a revert too: it must not look like a restart
  calls.length = 0;
  await mal.updateProgress('u', 20, 1, 'watching', undefined, 'revert');
  const malRevert1 = calls.filter((c) => c.method === 'put');
  assert.equal(malRevert1.length, 1);
  assert.equal(malRevert1[0].body.num_watched_episodes, '1');
  assert.equal(malRevert1[0].body.is_rewatching, undefined, 'MAL: reverting to episode 1 does not start a rewatch');

  // 4D: Kitsu, same three
  kitsuEntry = { status: 'completed', progress: 13, reconsuming: false, reconsumeCount: 0 };
  calls.length = 0;
  await kitsu.updateProgress('u', 30, 3, 'current', 18, false, 'scrobble');
  const kitsuRated = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuRated.length, 1, 'Kitsu: the rating of a loose episode is not dropped');
  assert.deepEqual(kitsuRated[0].body.data.attributes, { ratingTwenty: 18 }, 'Kitsu: and it changes neither progress nor status');

  calls.length = 0;
  await kitsu.updateProgress('u', 30, 3, 'current', 18, false, 'edit');
  const kitsuEdit = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuEdit.length, 1, 'Kitsu: a manual edit with a rating is saved');
  assert.equal(kitsuEdit[0].body.data.attributes.ratingTwenty, 18);
  assert.equal(kitsuEdit[0].body.data.attributes.status, 'completed', 'Kitsu: and a finished anime stays completed');

  calls.length = 0;
  await kitsu.updateProgress('u', 30, 12, 'current', undefined, true, 'revert');
  const kitsuRevert = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuRevert.length, 1, 'Kitsu: reverting the last episode of a completed anime reaches Kitsu');
  assert.equal(kitsuRevert[0].body.data.attributes.progress, 12);
  assert.equal(kitsuRevert[0].body.data.attributes.status, 'current');
  assert.equal(kitsuRevert[0].body.data.attributes.reconsuming, undefined, 'Kitsu: a revert never starts a rewatch');

  calls.length = 0;
  await kitsu.updateProgress('u', 30, 1, 'current', undefined, true, 'revert');
  const kitsuRevert1 = calls.filter((c) => c.method === 'patch');
  assert.equal(kitsuRevert1[0].body.data.attributes.progress, 1);
  assert.equal(kitsuRevert1[0].body.data.attributes.reconsuming, undefined, 'Kitsu: reverting to episode 1 does not start a rewatch');

  console.log('OK: rewatching completed anime enters rewatch mode, increments counters upon completion, and ignores loose episodes across AniList, MyAnimeList and Kitsu');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
