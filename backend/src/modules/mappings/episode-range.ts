import { Prisma } from '@prisma/client';

/**
 * A mapping covers the server's episodes episodeStart..episodeEnd (no end = open) of its season.
 * Several ranges of one season can point to different anime: a 24-episode season on Plex that
 * AniList splits in two cours is "1-12 -> part 1" and "13 -> part 2".
 */
export function episodeRangeWhere(episode: number): Prisma.TitleMappingWhereInput {
  return {
    episodeStart: { lte: episode },
    OR: [{ episodeEnd: null }, { episodeEnd: { gte: episode } }],
  };
}

/** The range that starts last wins, so "13-" beats "1-" for episode 14. */
export const episodeRangeOrder: Prisma.TitleMappingOrderByWithRelationInput = { episodeStart: 'desc' };

/** The tracker's episode: the range's first episode is the anime's episode 1. */
export function trackerEpisode(episode: number, mapping?: { episodeStart?: number } | null): number {
  return episode - ((mapping?.episodeStart ?? 1) - 1);
}

/** Range from a request: a whole number >= 1, an end not before the start, or 400. */
export function parseEpisodeRange(start: unknown, end: unknown): { episodeStart: number; episodeEnd: number | null } | string {
  const from = start === undefined || start === null || start === '' ? 1 : Number(start);
  const to = end === undefined || end === null || end === '' ? null : Number(end);
  if (!Number.isInteger(from) || from < 1) return 'The first episode must be a whole number from 1.';
  if (to !== null && (!Number.isInteger(to) || to < from)) return 'The last episode must be a whole number not before the first.';
  return { episodeStart: from, episodeEnd: to };
}
