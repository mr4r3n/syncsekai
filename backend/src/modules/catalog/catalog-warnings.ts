/**
 * One warning list per catalog card: a mapping to that anime waits for approval, or the last
 * scrobble of a server show mapped to it failed or was held. Computed per request (the catalog
 * items are cached, the mappings and history change all the time).
 */
export type CatalogWarningCode = 'PENDING_MAPPING' | 'SYNC_FAILED' | 'SYNC_HELD';
export interface CatalogWarning {
  code: CatalogWarningCode;
  detail?: string;
}

interface MappingLike {
  plexTitle: string;
  plexSeason: number | null;
  anilistMediaId: number | null;
  malMediaId: number | null;
  isApproved: boolean;
}
interface ScrobbleLike {
  showTitle: string;
  seasonNumber: number | null;
  anilistStatus: string;
  malStatus: string;
  kitsuStatus: string;
  errorMessage: string | null;
}

const showKey = (title: string, season: number | null | undefined) => `${title.trim().toLowerCase()}#${season || 1}`;

/** `history` newest first; `items` get `warnings` only when they have some. */
export function withCatalogWarnings<T extends { anilistId?: number; malId?: number }>(
  items: T[],
  mappings: MappingLike[],
  history: ScrobbleLike[],
): (T & { warnings?: CatalogWarning[] })[] {
  const latest = new Map<string, ScrobbleLike>();
  for (const h of history) {
    const key = showKey(h.showTitle, h.seasonNumber);
    if (!latest.has(key)) latest.set(key, h);
  }

  const byAnime = new Map<string, CatalogWarning[]>();
  const add = (m: MappingLike, w: CatalogWarning) => {
    for (const key of [m.anilistMediaId && `al${m.anilistMediaId}`, m.malMediaId && `mal${m.malMediaId}`]) {
      if (!key) continue;
      const list = byAnime.get(key) ?? [];
      if (!list.some((x) => x.code === w.code)) list.push(w);
      byAnime.set(key, list);
    }
  };
  for (const m of mappings) {
    if (!m.isApproved) add(m, { code: 'PENDING_MAPPING', detail: m.plexTitle });
    const last = latest.get(showKey(m.plexTitle, m.plexSeason));
    if (!last) continue;
    const statuses = [last.anilistStatus, last.malStatus, last.kitsuStatus];
    if (statuses.includes('FAILED')) add(m, { code: 'SYNC_FAILED', detail: last.errorMessage ?? undefined });
    else if (last.errorMessage && !statuses.includes('SUCCESS')) add(m, { code: 'SYNC_HELD', detail: last.errorMessage });
  }

  return items.map((item) => {
    const warnings = (item.anilistId && byAnime.get(`al${item.anilistId}`)) || (item.malId && byAnime.get(`mal${item.malId}`));
    return warnings ? { ...item, warnings } : item;
  });
}
