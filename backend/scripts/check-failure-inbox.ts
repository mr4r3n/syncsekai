/**
 * Check the administrator's failure inbox (common/failure-inbox.ts) with the cases of 21-22 Oct 2026.
 *
 *     npx ts-node -T scripts/check-failure-inbox.ts
 *
 * Pure data in, no database: ten episodes failed on AniList while its API was disabled (403), three
 * on Kitsu with a rejected token (401), two on MyAnimeList for another user (401).
 * - Each failure gets its cause; an error stored for only one of two failed trackers leaves the other
 *   "not recorded" instead of borrowing a reason that is not its own.
 * - Ten episodes of one anime on one tracker are one problem, not ten rows.
 * - A later sync that reaches the same episode or beyond, of the same user and anime on that tracker,
 *   resolves it; another user's, an earlier one, or one that stops short does not.
 * - A tracker is "failing" only from provider-level causes (403, 429, 5xx, timeouts): a user's rejected
 *   token or a missing anime says nothing about the tracker.
 */
import assert from 'node:assert/strict';
import { buildFailureInbox, classifyTrackerError, errorsByTracker, FailureRow, SuccessRow } from '../src/common/failure-inbox';

const at = (s: string) => new Date(`2026-10-${s}:00Z`);
const now = at('22T14:00');
const LV2 = 'Lv2 Kara Cheat datta Moto Yuusha Kouho no Mattari Isekai Life';
const SLIME = 'Slime Taoshite 300-nen, Shiranai Uchi ni Level MAX ni Nattemashita';

// --- classification ---
for (const [message, cause] of [
  ['Request failed with status code 401', 'LOGIN_REJECTED'],
  ['Kitsu failure: Request failed with status code 401', 'LOGIN_REJECTED'],
  ['Request failed with status code 403', 'ACCESS_REFUSED'],
  ['Request failed with status code 404', 'NOT_FOUND'],
  ['Request failed with status code 429', 'RATE_LIMITED'],
  ['AniList is busy right now. Try again in a minute.', 'RATE_LIMITED'],
  ['Request failed with status code 502', 'PROVIDER_ERROR'],
  ['timeout of 5000ms exceeded', 'PROVIDER_ERROR'],
  ['connect ECONNREFUSED 1.2.3.4:443', 'PROVIDER_ERROR'],
  ['Request failed with status code 422', 'BAD_REQUEST'],
  ['something we have never seen', 'OTHER'],
  ['', 'NOT_RECORDED'],
  [null, 'NOT_RECORDED'],
] as const) assert.equal(classifyTrackerError(message), cause, `${message} -> ${cause}`);

// --- one message per tracker ---
assert.deepEqual(errorsByTracker('AniList error: Request failed with status code 403', ['AniList', 'Kitsu']), { AniList: 'Request failed with status code 403' }, 'Kitsu has no reason of its own');
assert.deepEqual(errorsByTracker('Kitsu error: Kitsu failure: Request failed with status code 401', ['Kitsu']), { Kitsu: 'Kitsu failure: Request failed with status code 401' });
assert.deepEqual(errorsByTracker('AniList: boom 1 | MAL: boom 2 | Kitsu: boom 3', ['AniList', 'MAL', 'Kitsu']), { AniList: 'boom 1', MAL: 'boom 2', Kitsu: 'boom 3' }, 'the catalog\'s format');
assert.deepEqual(errorsByTracker('plain text', ['MAL']), { MAL: 'plain text' }, 'one unlabelled message goes to the one tracker that failed');
assert.deepEqual(errorsByTracker('plain text', ['MAL', 'Kitsu']), {}, 'but not to a guess between two');

// --- the rows of 21-22 Oct ---
let n = 0;
const row = (user: string, show: string, ep: number, when: string, failed: any, errorMessage: string | null): FailureRow => ({
  id: `r${n++}`, userId: user, username: user, showTitle: show, seasonNumber: 1, episodeNumber: ep, viewedAt: at(when), failed, errorMessage,
});
const outage = 'AniList error: Request failed with status code 403';
const failures: FailureRow[] = [
  ...[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((ep, i) => row('alice', LV2, ep, `21T${15 + Math.floor(i / 3)}:${10 + i}`, ['AniList'], outage)),
  ...[7, 8, 9].map((ep, i) => row('alice', SLIME, ep, `21T${22 + Math.floor(i / 3)}:${10 + i}`, ['AniList', 'Kitsu'], outage)),
  ...[9, 10, 11].map((ep, i) => row('alice', SLIME, ep, `22T1${2 + i}:30`, ['Kitsu'], 'Kitsu error: Kitsu failure: Request failed with status code 401')),
  row('bob', 'Mezametara Saikyou Soubi', 3, '18T13:53', ['MAL'], 'MAL error: Request failed with status code 401'),
  row('bob', 'Sekai Saikyou no Kouei', 12, '15T09:35', ['MAL'], 'MAL error: Request failed with status code 401'),
];
const flagged = new Set(['alice:Kitsu']);
const lastSuccessAt = { AniList: at('21T10:00'), MAL: at('20T10:00'), Kitsu: at('21T10:00') };
const inbox = buildFailureInbox({ failures, successes: [], flagged, lastSuccessAt, now });
const find = (user: string, show: string, tracker: string, cause: string) =>
  inbox.groups.find((g) => g.username === user && g.showTitle.startsWith(show) && g.tracker === tracker && g.cause === cause);

const lv2 = find('alice', 'Lv2', 'AniList', 'ACCESS_REFUSED')!;
assert.deepEqual(lv2.pendingEpisodes, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'ten rows, one problem');
assert.equal(lv2.state, 'PENDING');
assert.equal(find('alice', 'Slime', 'AniList', 'ACCESS_REFUSED')!.pendingEpisodes.length, 3);
assert.deepEqual(find('alice', 'Slime', 'Kitsu', 'NOT_RECORDED')!.pendingEpisodes, [7, 8, 9], 'Kitsu\'s reason was never stored: not borrowed from AniList');
const kitsu401 = find('alice', 'Slime', 'Kitsu', 'LOGIN_REJECTED')!;
assert.deepEqual(kitsu401.pendingEpisodes, [9, 10, 11]);
assert.equal(kitsu401.userNotified, true, 'her Kitsu connection is marked: she was told');
assert.equal(find('bob', 'Mezametara', 'MAL', 'LOGIN_REJECTED')!.userNotified, false, 'bob predates the notice: not told');
assert.equal(inbox.groups.filter((g) => g.state === 'PENDING').length, inbox.groups.length);

// --- the trackers as a whole ---
const health = Object.fromEntries(inbox.trackers.map((t) => [t.tracker, t]));
assert.equal(health.AniList.state, 'FAILING', 'AniList: many 403 lately and nothing worked since');
assert.equal(health.AniList.cause, 'ACCESS_REFUSED');
assert.equal(health.Kitsu.state, 'OK', 'a rejected token is one user\'s, not Kitsu being down');
assert.equal(health.MAL.state, 'OK');
assert.equal(buildFailureInbox({ failures, successes: [], flagged, lastSuccessAt: { ...lastSuccessAt, AniList: at('22T13:00') }, now }).trackers[0].state, 'OK', 'AniList worked after its last failure: back');
assert.equal(buildFailureInbox({ failures, successes: [], flagged, lastSuccessAt, now: at('25T00:00') }).trackers[0].state, 'OK', 'old failures do not keep it red');

// --- resolved by a later sync ---
const ok = (user: string, show: string, ep: number, when: string, tracker: any = 'AniList'): SuccessRow => ({ userId: user, showTitle: show, seasonNumber: 1, episodeNumber: ep, viewedAt: at(when), ok: [tracker] });
const stateOf = (successes: SuccessRow[]) => find('alice', 'Lv2', 'AniList', 'ACCESS_REFUSED') && buildFailureInbox({ failures, successes, flagged, lastSuccessAt, now }).groups.find((g) => g.showTitle === LV2 && g.tracker === 'AniList');
assert.equal(stateOf([ok('alice', LV2, 12, '22T16:00')])!.state, 'RESOLVED', 'catching up to episode 12 covers 3 to 12');
assert.equal(stateOf([ok('alice', LV2.toUpperCase(), 12, '22T16:00')])!.state, 'RESOLVED', 'titles compare ignoring case');
const partial = stateOf([ok('alice', LV2, 8, '22T16:00')])!;
assert.equal(partial.state, 'PENDING');
assert.deepEqual(partial.pendingEpisodes, [9, 10, 11, 12], 'reaching episode 8 settles 3 to 8 only');
assert.deepEqual(partial.resolvedEpisodes, [3, 4, 5, 6, 7, 8]);
assert.equal(stateOf([ok('bob', LV2, 12, '22T16:00')])!.state, 'PENDING', 'another user\'s sync fixes nothing');
assert.equal(stateOf([ok('alice', LV2, 12, '22T16:00', 'MAL')])!.state, 'PENDING', 'nor does another tracker');
assert.equal(stateOf([ok('alice', LV2, 12, '20T10:00')])!.state, 'PENDING', 'nor one from before the failure');
const all = buildFailureInbox({ failures, successes: [ok('alice', LV2, 12, '22T16:00')], flagged, lastSuccessAt, now });
assert.deepEqual(all.counts, { pending: inbox.groups.length - 1, resolved: 1 });
assert.equal(all.groups[all.groups.length - 1].state, 'RESOLVED', 'resolved ones go last');

console.log('OK: failures grouped by cause, resolved by later syncs, and a tracker only red when it is the tracker that fails');
