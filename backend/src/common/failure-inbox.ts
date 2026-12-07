/**
 * The administrator's inbox of sync failures: turns the rows the history marks FAILED into a short
 * list of problems (one per user, anime and tracker, with the cause), tells which ones a later
 * sync already fixed, and says which tracker looks down as a whole.
 *
 * Pure functions over plain data, so check-failure-inbox.ts can run them without a database.
 * The admin page (frontend/src/app/(dashboard)/admin/failed-scrobbles) is the only reader.
 */

export type Tracker = 'AniList' | 'MAL' | 'Kitsu';
export const TRACKERS: Tracker[] = ['AniList', 'MAL', 'Kitsu'];

export type FailureCause =
  | 'LOGIN_REJECTED' // 401: the user's saved token no longer works; only they can fix it
  | 'ACCESS_REFUSED' // 403: AniList answers it to everyone while its API is disabled
  | 'NOT_FOUND' // 404: the tracker has no such anime or entry: check the mapping
  | 'RATE_LIMITED' // 429 or our own "busy" answer: it passes by itself
  | 'PROVIDER_ERROR' // 5xx, timeouts, network: the tracker is not answering
  | 'BAD_REQUEST' // 400/422: the tracker refused the data we sent
  | 'NOT_RECORDED' // old rows, or a second tracker whose reason was not stored
  | 'OTHER';

/** Causes that say something about the tracker as a whole, not about one user or one title. */
const PROVIDER_LEVEL: FailureCause[] = ['ACCESS_REFUSED', 'PROVIDER_ERROR', 'RATE_LIMITED'];

export function classifyTrackerError(message?: string | null): FailureCause {
  if (!message || !message.trim()) return 'NOT_RECORDED';
  if (/status code 401\b|invalid token/i.test(message)) return 'LOGIN_REJECTED';
  if (/status code 403\b/.test(message)) return 'ACCESS_REFUSED';
  if (/status code 404\b/.test(message)) return 'NOT_FOUND';
  if (/status code 429\b|TRACKER_BUSY|busy right now|rate limit/i.test(message)) return 'RATE_LIMITED';
  if (/status code 5\d\d\b|timeout of|ECONN|ENOTFOUND|ETIMEDOUT|EHOSTUNREACH|socket hang up/i.test(message)) return 'PROVIDER_ERROR';
  if (/status code (400|422)\b/.test(message)) return 'BAD_REQUEST';
  return 'OTHER';
}

const LABELS: Array<[RegExp, Tracker]> = [
  [/^anilist\b/i, 'AniList'],
  [/^(mal|myanimelist)\b/i, 'MAL'],
  [/^kitsu\b/i, 'Kitsu'],
];

/**
 * Splits a stored error into one message per tracker. The history keeps "AniList error: …",
 * "MAL error: …", "Kitsu error: …" or, from the catalog, "AniList: … | MAL: …". A single
 * unlabelled message is given to the only tracker that failed; with several, the ones without
 * a label of their own stay unknown (the sync only stored the first error).
 */
export function errorsByTracker(errorMessage: string | null | undefined, failed: Tracker[]): Partial<Record<Tracker, string>> {
  const out: Partial<Record<Tracker, string>> = {};
  const text = (errorMessage || '').trim();
  if (!text) return out;
  for (const segment of text.split(' | ')) {
    const m = /^([A-Za-z]+)(?: error)?:\s*(.*)$/s.exec(segment.trim());
    const tracker = m && LABELS.find(([re]) => re.test(m[1]))?.[1];
    if (m && tracker && !out[tracker]) out[tracker] = m[2];
  }
  if (Object.keys(out).length === 0 && failed.length === 1) out[failed[0]] = text;
  return out;
}

export interface FailureRow {
  id: string;
  userId: string;
  username: string;
  showTitle: string;
  seasonNumber: number;
  episodeNumber: number;
  viewedAt: Date;
  failed: Tracker[];
  errorMessage: string | null;
}

export interface SuccessRow {
  userId: string;
  showTitle: string;
  seasonNumber: number;
  episodeNumber: number;
  viewedAt: Date;
  ok: Tracker[];
}

export interface FailureGroup {
  id: string;
  userId: string;
  username: string;
  showTitle: string;
  seasonNumber: number;
  tracker: Tracker;
  cause: FailureCause;
  state: 'PENDING' | 'RESOLVED';
  pendingEpisodes: number[];
  resolvedEpisodes: number[];
  firstAt: string;
  lastAt: string;
  /** The user's connection to this tracker is marked "reconnect": they were told (login rejected). */
  userNotified: boolean;
  /** The tracker's own message for the latest failure, as stored. */
  sampleError: string | null;
}

export interface TrackerHealth {
  tracker: Tracker;
  state: 'OK' | 'FAILING';
  /** Provider-level cause behind the recent failures, when FAILING. */
  cause: FailureCause | null;
  recentFailures: number;
  lastFailureAt: string | null;
  lastSuccessAt: string | null;
}

export interface FailureInbox {
  trackers: TrackerHealth[];
  groups: FailureGroup[];
  counts: { pending: number; resolved: number };
}

export interface InboxInput {
  failures: FailureRow[];
  successes: SuccessRow[];
  /** `${userId}:${tracker}` of connections marked "reconnect". */
  flagged: Set<string>;
  /** The newest SUCCESS of each tracker across all users. */
  lastSuccessAt: Partial<Record<Tracker, Date | null>>;
  now: Date;
  /** How far back a failure still counts as "recent" for a tracker's health (overnight nobody watches: 6 h would call a tracker that is still down "fine"). */
  recentMs?: number;
}

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function buildFailureInbox(input: InboxInput): FailureInbox {
  const { failures, successes, flagged, lastSuccessAt, now } = input;
  const recentMs = input.recentMs ?? 24 * 60 * 60 * 1000;
  const groups = new Map<string, FailureGroup & { _all: Date[] }>();
  const recent = new Map<Tracker, { count: number; last: Date | null; causes: Map<FailureCause, number> }>();
  for (const t of TRACKERS) recent.set(t, { count: 0, last: null, causes: new Map() });

  for (const row of failures) {
    const perTracker = errorsByTracker(row.errorMessage, row.failed);
    for (const tracker of row.failed) {
      const message = perTracker[tracker] ?? null;
      const cause = classifyTrackerError(message);

      // Fixed by a later sync of the same anime on that tracker that reached this episode or beyond
      // (a tracker keeps one progress number, so catching up once covers every episode before it).
      const fixed = successes.some(
        (s) =>
          s.userId === row.userId &&
          s.ok.includes(tracker) &&
          s.seasonNumber === row.seasonNumber &&
          sameTitle(s.showTitle, row.showTitle) &&
          s.episodeNumber >= row.episodeNumber &&
          s.viewedAt.getTime() > row.viewedAt.getTime(),
      );

      const key = `${row.userId}|${row.showTitle.trim().toLowerCase()}|${row.seasonNumber}|${tracker}|${cause}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          id: key,
          userId: row.userId,
          username: row.username,
          showTitle: row.showTitle,
          seasonNumber: row.seasonNumber,
          tracker,
          cause,
          state: 'RESOLVED',
          pendingEpisodes: [],
          resolvedEpisodes: [],
          firstAt: row.viewedAt.toISOString(),
          lastAt: row.viewedAt.toISOString(),
          userNotified: cause === 'LOGIN_REJECTED' && flagged.has(`${row.userId}:${tracker}`),
          sampleError: message,
          _all: [],
        };
        groups.set(key, g);
      }
      (fixed ? g.resolvedEpisodes : g.pendingEpisodes).push(row.episodeNumber);
      g._all.push(row.viewedAt);
      if (row.viewedAt.toISOString() < g.firstAt) g.firstAt = row.viewedAt.toISOString();
      if (row.viewedAt.toISOString() > g.lastAt) {
        g.lastAt = row.viewedAt.toISOString();
        g.sampleError = message ?? g.sampleError;
      }

      if (PROVIDER_LEVEL.includes(cause) && now.getTime() - row.viewedAt.getTime() <= recentMs) {
        const r = recent.get(tracker)!;
        r.count++;
        if (!r.last || row.viewedAt > r.last) r.last = row.viewedAt;
        r.causes.set(cause, (r.causes.get(cause) || 0) + 1);
      }
    }
  }

  const list: FailureGroup[] = [...groups.values()].map(({ _all, ...g }) => {
    const uniq = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);
    const pending = uniq(g.pendingEpisodes);
    return { ...g, pendingEpisodes: pending, resolvedEpisodes: uniq(g.resolvedEpisodes).filter((e) => !pending.includes(e)), state: pending.length ? 'PENDING' : 'RESOLVED' };
  });
  list.sort((a, b) => (a.state === b.state ? b.lastAt.localeCompare(a.lastAt) : a.state === 'PENDING' ? -1 : 1));

  const trackers: TrackerHealth[] = TRACKERS.map((tracker) => {
    const r = recent.get(tracker)!;
    const success = lastSuccessAt[tracker] ?? null;
    // Down as a whole: at least two provider-level failures lately and nothing has worked since the last.
    const failing = r.count >= 2 && r.last !== null && (!success || success < r.last);
    const cause = failing ? [...r.causes.entries()].sort((a, b) => b[1] - a[1])[0][0] : null;
    return {
      tracker,
      state: failing ? 'FAILING' : 'OK',
      cause,
      recentFailures: r.count,
      lastFailureAt: r.last ? r.last.toISOString() : null,
      lastSuccessAt: success ? success.toISOString() : null,
    };
  });

  return {
    trackers,
    groups: list,
    counts: { pending: list.filter((g) => g.state === 'PENDING').length, resolved: list.filter((g) => g.state === 'RESOLVED').length },
  };
}
