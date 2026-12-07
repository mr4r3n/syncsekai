'use client';

import { Star } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';

/** Pieces of the statistics page (/stats). */

export interface StatTile {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  /** Context under the value, one line each. */
  notes?: string[];
  accent?: string;
}

// Column counts that divide the tile count, so every row is full at every width.
const TILE_GRID: Record<number, string> = {
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-2 lg:grid-cols-4',
};

/** Label and icon on the right of a tile (which must be an @container), never wrapped; a narrow tile shows only the icon. */
export function TileLabel({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <span className="flex items-center gap-1.5 min-w-0 shrink text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]" title={label}>
      <span className="sr-only @min-[200px]:not-sr-only @min-[200px]:truncate">{label}</span>
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
    </span>
  );
}

/** Figures in a grid whose rows always come out full: the value on the left, what it is on the right, context underneath. */
export function StatTiles({ tiles }: { tiles: StatTile[] }) {
  return (
    <div className={`grid gap-3.5 ${TILE_GRID[tiles.length] ?? 'grid-cols-2 lg:grid-cols-4'}`}>
      {tiles.map((tile) => (
        <div key={tile.label} className="@container glass-card p-4 sm:p-5 min-w-0 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className={`text-3xl @min-[200px]:text-4xl font-bold font-heading leading-none whitespace-nowrap shrink-0 ${tile.accent ?? ''}`}>
              {tile.value}
            </div>
            <TileLabel icon={tile.icon} label={tile.label} />
          </div>
          <div className="mt-auto space-y-1 min-w-0">
            {tile.notes?.map((n) => (
              <p key={n} className="text-sm leading-snug text-[var(--text-secondary)] truncate" title={n}>
                {n}
              </p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const GENRE_COLORS = ['bg-[var(--accent-primary)]', 'bg-sky-400', 'bg-violet-400', 'bg-emerald-400', 'bg-amber-400'];
const SQUARES = 20;

/** Top genres as rows of small blocks: the first fills the row, the rest in proportion. */
export function GenreSquares({ genres }: { genres: { name: string; count: number }[] }) {
  const { t } = useI18n();
  const max = genres[0]?.count || 1;
  return (
    <ul className="space-y-3">
      {genres.map((g, i) => {
        const filled = Math.max(1, Math.round((g.count / max) * SQUARES));
        return (
          <li key={g.name} className="space-y-1.5">
            <div className="flex justify-between gap-3 text-xs">
              <span className="font-semibold truncate">{g.name}</span>
              <span className="font-mono text-[var(--text-muted)] shrink-0">{t('wrapped.nEpisodes', { n: g.count })}</span>
            </div>
            <div
              className="grid gap-[3px]"
              style={{ gridTemplateColumns: `repeat(${SQUARES}, minmax(0, 1fr))` }}
              role="img"
              aria-label={`${g.name}: ${t('wrapped.nEpisodes', { n: g.count })}`}
            >
              {Array.from({ length: SQUARES }, (_, s) => (
                <span
                  key={s}
                  style={{ aspectRatio: '2 / 1' }}
                  className={`rounded-[2px] ${s < filled ? GENRE_COLORS[i % GENRE_COLORS.length] : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)]'}`}
                />
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
export const perDay = (episodes: number, days: number) => (days ? Math.round((episodes / days) * 10) / 10 : 0);

/** Main studios as a short ranking, bars in proportion to the first. */
export function StudioBars({ studios }: { studios: { name: string; count: number }[] }) {
  const { t } = useI18n();
  const max = studios[0]?.count || 1;
  return (
    <ol className="space-y-3">
      {studios.map((s, i) => (
        <li key={s.name} className="space-y-1.5">
          <div className="flex justify-between gap-3 text-xs">
            <span className="font-semibold truncate">
              <span className="font-mono text-[var(--text-muted)] mr-2">{i + 1}</span>
              {s.name}
            </span>
            <span className="font-mono text-[var(--text-muted)] shrink-0">{t('wrapped.nEpisodes', { n: s.count })}</span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--bg-surface)] overflow-hidden">
            <div className="h-full rounded-full bg-[var(--accent-primary)]" style={{ width: `${Math.max(3, (s.count / max) * 100)}%`, opacity: 1 - i * 0.15 }} />
          </div>
        </li>
      ))}
    </ol>
  );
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

function Poster({ src, className }: { src: string | null; className: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- covers come from our own cache
    <img src={src} alt="" className={`object-cover bg-[var(--bg-surface)] ${className}`} />
  ) : (
    <div className={`bg-[var(--bg-surface)] ${className}`} aria-hidden="true" />
  );
}

function useFormatLabel() {
  const { t } = useI18n();
  return (format: string | null) => {
    if (!format) return null;
    const key = `stats.format.${format}`;
    const label = t(key);
    return label === key ? format.replace(/_/g, ' ') : label;
  };
}

/** The most watched anime as horizontal cards, one per row: dimmed banner behind, poster and details. */
export function TopAnimeList({ anime }: { anime: TopAnime[] }) {
  const { t } = useI18n();
  const formatLabel = useFormatLabel();
  return (
    <ol className="space-y-3">
      {anime.map((a, i) => {
        // More episodes than the anime has (rewatches, absolute numbering): no fraction, just the count.
        const total = a.totalEpisodes && a.episodes <= a.totalEpisodes ? a.totalEpisodes : null;
        const share = total ? a.episodes / total : null;
        return (
          <li key={`${a.mediaId}-${a.title}`} className="relative overflow-hidden rounded-[10px] border border-[var(--glass-border)] bg-[var(--bg-surface)] min-w-0">
            {a.banner ? (
              // eslint-disable-next-line @next/next/no-img-element -- banners come from our own cache
              <img src={a.banner} alt="" className="absolute inset-0 w-full h-full object-cover opacity-25" />
            ) : (
              a.cover && (
                // eslint-disable-next-line @next/next/no-img-element -- without a banner, the cover blurred
                <img src={a.cover} alt="" className="absolute inset-0 w-full h-full object-cover blur-xl opacity-25" />
              )
            )}
            <div className="relative flex gap-3 p-3">
              <div className="relative shrink-0">
                <Poster src={a.cover} className="w-16 h-[90px] rounded-[6px] shadow-lg ring-1 ring-black/20" />
                <span className="glass-pill absolute -top-1.5 -left-1.5 rounded-full px-2 py-0.5 text-[11px] font-mono font-bold">#{i + 1}</span>
              </div>
              <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                <div className="flex items-start gap-2">
                  <p className="flex-1 min-w-0 text-sm font-semibold leading-snug line-clamp-2" title={a.title}>{a.title}</p>
                  {a.averageScore != null && (
                    <span className="glass-pill shrink-0 rounded-full px-2 py-0.5 text-[11px] font-mono flex items-center gap-1">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                      {a.averageScore}%
                    </span>
                  )}
                </div>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {[formatLabel(a.format), a.seasonYear, a.studio].filter(Boolean).join(' · ')}
                </p>
                <div className="mt-auto flex items-center gap-2">
                  {share != null && (
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-app)] overflow-hidden">
                      <div className="h-full rounded-full bg-[var(--accent-primary)]" style={{ width: `${Math.max(3, share * 100)}%` }} />
                    </div>
                  )}
                  <span className="glass-pill shrink-0 rounded-full px-2 py-0.5 text-[11px] font-mono">
                    {total ? `${a.episodes} / ${total}` : t('wrapped.nEpisodes', { n: a.episodes })}
                  </span>
                </div>
                {a.genres.length > 0 && (
                  <div className="hidden @sm:flex flex-wrap gap-1">
                    {a.genres.map((g) => (
                      <span key={g} className="text-[10px] px-2 py-0.5 rounded-full border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        {g}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
