/**
 * A result of the mapping search (/api/mappings/search-remote) comes from AniList or, when AniList
 * finds nothing, from Kitsu. A Kitsu result carries the AniList id only when Kitsu knows it, so the
 * AniList id alone cannot tell two results apart, nor name the one picked.
 */
export const remoteAnimeKey = (anime: any): string =>
  anime?.id ? `anilist-${anime.id}` : `kitsu-${anime?.kitsuId}`;

/** "AniList #209502", or "Kitsu #51012" for one Kitsu cannot place on AniList. */
export const remoteAnimeLabel = (anime: any): string =>
  anime?.id ? `AniList #${anime.id}` : `Kitsu #${anime?.kitsuId}`;
