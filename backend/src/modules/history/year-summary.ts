/**
 * "Year in review" (Wrapped) from the user's own history, without network or database:
 * the service passes the rows, the mappings and the AniList data it already has.
 */

export interface SummaryRow {
  showTitle: string;
  seasonNumber: number | null;
  episodeNumber: number;
  viewedAt: Date;
}

export interface SummaryMapping {
  plexTitle: string;
  plexSeason: number | null;
  episodeStart: number;
  episodeEnd: number | null;
  anilistMediaId: number | null;
  anilistTitle?: string | null;
  isGlobal?: boolean;
}

export interface MediaInfo {
  title: string;
  genres: string[];
  studio: string | null;
  /** Minutes per episode; null when AniList does not know it. */
  duration: number | null;
  cover: string | null;
  /** Wide AniList banner, when the anime has one. */
  banner?: string | null;
  /** TV, MOVIE, OVA…; total episodes, season year and AniList's average score (0–100), when known. */
  format?: string | null;
  totalEpisodes?: number | null;
  seasonYear?: number | null;
  averageScore?: number | null;
}

export interface TopAnime {
  title: string;
  mediaId: number | null;
  cover: string | null;
  episodes: number;
  banner: string | null;
  format: string | null;
  totalEpisodes: number | null;
  seasonYear: number | null;
  averageScore: number | null;
  studio: string | null;
  genres: string[];
}

/** Minutes counted for an episode whose length is unknown: the usual TV anime episode. */
export const DEFAULT_EPISODE_MINUTES = 24;

/**
 * The AniList id a history row was synced to: the user's own mapping first, then a global one;
 * the mapping of that title and season, the episode range holding the episode first. A season
 * never borrows another season's anime (season 2 would count as more episodes of season 1).
 * Seasons after the first also try a "<title> S<n>" mapping, the name some libraries give them.
 */
export function mediaIdResolver(mappings: SummaryMapping[]) {
  const ordered = [...mappings].sort((a, b) => Number(!!a.isGlobal) - Number(!!b.isGlobal));
  const key = (title: string) => title.toLowerCase().trim();
  const find = (title: string, season: number, episode: number) => {
    const same = ordered.filter((m) => m.anilistMediaId && key(m.plexTitle) === title && (m.plexSeason || 1) === season);
    const inRange = same.find((m) => m.episodeStart <= episode && (m.episodeEnd == null || m.episodeEnd >= episode));
    return (inRange ?? same[0])?.anilistMediaId ?? null;
  };
  return (row: SummaryRow): number | null => {
    const title = key(row.showTitle);
    const season = row.seasonNumber || 1;
    return find(title, season, row.episodeNumber) ?? (season > 1 ? find(`${title} s${season}`, 1, row.episodeNumber) : null);
  };
}

const top = (counts: Map<string, number>, n: number) =>
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([name, count]) => ({ name, count }));

export function summarizeYear(
  year: number,
  rows: SummaryRow[],
  mediaIdOf: (row: SummaryRow) => number | null,
  media: Map<number, MediaInfo>,
) {
  // Two plays of the same episode (or a repeated webhook) are one episode.
  const seen = new Set<string>();
  const episodes: { row: SummaryRow; mediaId: number | null }[] = [];
  for (const row of [...rows].sort((a, b) => a.viewedAt.getTime() - b.viewedAt.getTime())) {
    const id = `${row.showTitle.toLowerCase().trim()}|${row.seasonNumber || 1}|${row.episodeNumber}`;
    if (seen.has(id)) continue;
    seen.add(id);
    episodes.push({ row, mediaId: mediaIdOf(row) });
  }

  let minutes = 0;
  let estimated = 0;
  const byAnime = new Map<string, TopAnime>();
  const genres = new Map<string, number>();
  const studios = new Map<string, number>();
  const byMonth = new Array(12).fill(0);
  /** Episodes per weekday, Monday first (UTC, like the days). */
  const byWeekday = new Array(7).fill(0);
  const days = new Set<string>();

  for (const { row, mediaId } of episodes) {
    const info = mediaId ? media.get(mediaId) : undefined;
    if (info?.duration) minutes += info.duration;
    else {
      minutes += DEFAULT_EPISODE_MINUTES;
      estimated++;
    }
    // Without an AniList id each season is its own entry, so two seasons never add up as one.
    const season = row.seasonNumber || 1;
    const animeKey = mediaId ? `al:${mediaId}` : `t:${row.showTitle.toLowerCase().trim()}|${season}`;
    const anime = byAnime.get(animeKey) ?? {
      title: info?.title || (season > 1 ? `${row.showTitle} S${season}` : row.showTitle),
      mediaId,
      cover: info?.cover ?? null,
      episodes: 0,
      banner: info?.banner ?? null,
      format: info?.format ?? null,
      totalEpisodes: info?.totalEpisodes ?? null,
      seasonYear: info?.seasonYear ?? null,
      averageScore: info?.averageScore ?? null,
      studio: info?.studio ?? null,
      genres: (info?.genres ?? []).slice(0, 3),
    };
    anime.episodes++;
    byAnime.set(animeKey, anime);
    for (const g of info?.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + 1);
    if (info?.studio) studios.set(info.studio, (studios.get(info.studio) ?? 0) + 1);
    byMonth[row.viewedAt.getUTCMonth()]++;
    byWeekday[(row.viewedAt.getUTCDay() + 6) % 7]++;
    days.add(row.viewedAt.toISOString().slice(0, 10));
  }

  // Longest run of consecutive days with something watched.
  let longestStreak = 0;
  let run = 0;
  let prev = 0;
  for (const d of [...days].sort()) {
    const t = Date.parse(`${d}T00:00:00Z`);
    run = prev && t - prev === 86_400_000 ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    prev = t;
  }

  const busiest = byMonth.reduce((best, n, m) => (n > byMonth[best] ? m : best), 0);
  const first = episodes[0];

  return {
    year,
    plays: rows.length,
    episodes: episodes.length,
    shows: byAnime.size,
    minutes,
    /** Episodes whose length was not known and counted as DEFAULT_EPISODE_MINUTES. */
    estimatedEpisodes: estimated,
    activeDays: days.size,
    longestStreak,
    /** The run of consecutive days ending on lastDay (the current streak if lastDay is today or yesterday). */
    lastRun: run,
    lastDay: prev ? new Date(prev).toISOString().slice(0, 10) : null,
    byWeekday,
    /** Anime whose every episode (per AniList's count) was watched in the period. */
    completed: [...byAnime.values()].filter((a) => a.totalEpisodes && a.episodes >= a.totalEpisodes).length,
    busiestMonth: episodes.length ? { month: busiest, episodes: byMonth[busiest] } : null,
    byMonth,
    topAnime: [...byAnime.values()].sort((a, b) => b.episodes - a.episodes || a.title.localeCompare(b.title)).slice(0, 6),
    genres: top(genres, 5),
    studios: top(studios, 5),
    firstAnime: first
      ? { title: (first.mediaId && media.get(first.mediaId)?.title) || first.row.showTitle, date: first.row.viewedAt.toISOString().slice(0, 10) }
      : null,
  };
}

export type YearSummary = ReturnType<typeof summarizeYear>;
