'use client';

import { useEffect, useState } from 'react';
import { BarChart2, Clock, Film, CalendarDays, Star } from 'lucide-react';
import { api } from '@/lib/api';
import { Topbar } from '@/components/Topbar';
import { useSidebar } from '@/components/SidebarProvider';
import { useI18n } from '@/i18n/I18nProvider';
import { StatTiles, GenreSquares, StudioBars, TopAnimeList, type TopAnime } from '@/components/ViewingStats';
import { StatsCardShare } from './StatsCardShare';

interface ViewingSummary {
  all: boolean;
  year: number;
  years: number[];
  episodes: number;
  shows: number;
  minutes: number;
  estimatedEpisodes: number;
  activeDays: number;
  longestStreak: number;
  meanScore: number | null;
  ratedCount: number;
  favorites: number;
  since: string | null;
  lastRun: number;
  lastDay: string | null;
  byWeekday: number[];
  completed: number;
  busiestMonth: { month: number; episodes: number } | null;
  byMonth: number[];
  topAnime: TopAnime[];
  genres: { name: string; count: number }[];
  studios: { name: string; count: number }[];
  firstAnime: { title: string; date: string } | null;
}

/** Viewing statistics: the whole history or one year, plus the public stats card. */
export default function StatsPage() {
  const { t, locale } = useI18n();
  const { isCollapsed } = useSidebar();
  const [period, setPeriod] = useState<'all' | number>('all');
  const [data, setData] = useState<ViewingSummary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    api.history
      .getWrapped(period)
      .then(setData)
      .catch((e: any) => setError(e.message));
  }, [period]);

  const dateLocale = locale === 'es' ? 'es-ES' : 'en-GB';
  const monthName = (m: number, style: 'long' | 'short' = 'long') =>
    new Date(Date.UTC(2000, m, 15)).toLocaleDateString(dateLocale, { month: style, timeZone: 'UTC' });
  const hours = data ? Math.round(data.minutes / 60) : 0;
  const maxMonth = data ? Math.max(1, ...data.byMonth) : 1;

  // Days the period spans so far (UTC, like the server): from its start to today, or to 31 December of a past year.
  const today = new Date().toISOString().slice(0, 10);
  const spanDays = (() => {
    if (!data?.since) return 0;
    const end = data.all || data.year === new Date().getUTCFullYear() ? today : `${data.year}-12-31`;
    return Math.max(1, Math.round((Date.parse(end) - Date.parse(data.since)) / 86_400_000) + 1);
  })();

  // Four tiles at most: each figure brings its context in the notes instead of a tile of its own.
  const tiles = data
    ? [
        {
          icon: Clock,
          label: t('wrapped.hours'),
          value: hours,
          notes: [t('settings.netDays', { days: Math.round((hours / 24) * 10) / 10 }), t('wrapped.nEpisodes', { n: data.episodes })],
        },
        {
          icon: Film,
          label: t('wrapped.anime'),
          value: data.shows,
          notes: [
            t('stats.completed', { n: data.completed }),
            t('stats.perAnime', { n: data.shows ? Math.round((data.episodes / data.shows) * 10) / 10 : 0 }),
          ],
        },
        {
          icon: CalendarDays,
          label: t('wrapped.activeDays'),
          value: data.activeDays,
          // Two short lines like the other tiles: two tiles share a row on phones.
          notes: [
            t('stats.ofDays', { n: spanDays }),
            t('stats.streakBest', { n: data.longestStreak }),
          ],
        },
        // Rating and favourites only make sense over the whole history.
        ...(data.all
          ? [
              {
                icon: Star,
                label: t('settings.statMeanScore'),
                value: data.meanScore ?? '—',
                accent: 'text-amber-400',
                notes: [t('stats.ratedCount', { n: data.ratedCount }), t('stats.favoritesCount', { n: data.favorites })],
              },
            ]
          : []),
      ]
    : [];

  const periods: ('all' | number)[] = ['all', ...(data?.years ?? [])];

  return (
    <div
      className={`min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] transition-all duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] ${
        isCollapsed ? 'md:pl-[72px]' : 'md:pl-[260px]'
      }`}
    >
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar rootLabel={t('navigation.userLibrary')} currentLabel={t('navigation.statistics')} />

        <main className="w-full px-4 sm:px-6 md:px-8 py-8 space-y-6 min-w-0">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl font-bold font-heading flex items-center gap-2">
                <BarChart2 className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
                {!data || data.all ? t('stats.title') : t('wrapped.title', { year: data.year })}
              </h1>
              <p className="text-sm text-[var(--text-secondary)]">{t('stats.subtitle')}</p>
            </div>
            {data && (
              <div role="group" aria-label={t('wrapped.chooseYear')} className="flex flex-wrap gap-1.5">
                {periods.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={p === period}
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1.5 rounded-[6px] text-xs font-mono border transition-colors ${
                      p === period
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-[var(--nav-active-border)]'
                        : 'border-[var(--glass-border)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {p === 'all' ? t('stats.allTime') : p}
                  </button>
                ))}
              </div>
            )}
          </header>

          {error && <p className="text-sm text-[var(--status-danger)]">{error}</p>}
          {!data && !error && <StatsSkeleton label={t('common.loading')} />}

          {data && data.episodes === 0 && (
            <div className="glass-card p-8 text-center text-sm text-[var(--text-secondary)]">
              {data.all ? t('settings.noStatsYet') : t('wrapped.empty', { year: data.year })}
            </div>
          )}

          {data && data.episodes > 0 && (
            <>
              <StatTiles tiles={tiles} />
              {data.estimatedEpisodes > 0 && <p className="text-[11px] text-[var(--text-muted)] -mt-3">{t('wrapped.hoursEstimated')}</p>}

              <div className="grid gap-6 lg:grid-cols-2 items-start">
              <section className="@container glass-card p-5 space-y-4 min-w-0">
                <h2 className="text-sm font-bold font-heading">{t('wrapped.topAnime')}</h2>
                <TopAnimeList anime={data.topAnime} />
              </section>

              <div className="space-y-6 min-w-0">
                <section className="glass-card p-5 space-y-4 min-w-0">
                  <h2 className="text-sm font-bold font-heading">{t('wrapped.genres')}</h2>
                  {data.genres.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">{t('wrapped.noGenres')}</p>
                  ) : (
                    <GenreSquares genres={data.genres} />
                  )}
                </section>
                <section className="glass-card p-5 space-y-4 min-w-0">
                  <h2 className="text-sm font-bold font-heading">{t('wrapped.studios')}</h2>
                  {data.studios.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">{t('wrapped.noGenres')}</p>
                  ) : (
                    <StudioBars studios={data.studios} />
                  )}
                </section>
              </div>
              </div>

              {/* Months only make sense within one year. */}
              {!data.all && (
                <section className="glass-card p-5 space-y-4 min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-sm font-bold font-heading">{t('wrapped.byMonth')}</h2>
                    {data.busiestMonth && (
                      <span className="text-xs text-[var(--text-secondary)]">
                        {t('wrapped.busiestMonth', { month: monthName(data.busiestMonth.month), n: data.busiestMonth.episodes })}
                      </span>
                    )}
                  </div>
                  <div
                    className="grid gap-1.5 sm:gap-3 items-end h-32"
                    style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))' }}
                    role="img"
                    aria-label={t('wrapped.byMonth')}
                  >
                    {data.byMonth.map((n, m) => (
                      <div key={m} className="flex flex-col items-center justify-end gap-1 h-full" title={`${monthName(m)}: ${n}`}>
                        <div
                          className={`w-full rounded-t-[3px] ${n ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-surface)]'}`}
                          style={{ height: `${Math.max(4, (n / maxMonth) * 100)}%` }}
                        />
                        <span className="text-[9px] sm:text-[10px] font-mono uppercase text-[var(--text-muted)]">{monthName(m, 'short').slice(0, 3)}</span>
                      </div>
                    ))}
                  </div>
                  {data.firstAnime && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {t('wrapped.firstAnime', {
                        title: data.firstAnime.title,
                        date: new Date(`${data.firstAnime.date}T12:00:00Z`).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long' }),
                      })}
                    </p>
                  )}
                </section>
              )}
            </>
          )}

          <StatsCardShare />
        </main>
      </div>
    </div>
  );
}

/** The page's shape while the summary loads: four tiles, the top anime and the genres and studios cards. */
function StatsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="space-y-6">
      <span className="sr-only">{label}</span>
      <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="glass-card p-4 sm:p-5 flex flex-col gap-4">
            <div className="skeleton h-9 w-20" />
            <div className="mt-auto space-y-2">
              <div className="skeleton h-3.5 w-28" />
              <div className="skeleton h-3.5 w-20" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2 items-start" aria-hidden="true">
        <div className="glass-card p-5 space-y-3">
          <div className="skeleton h-4 w-28" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex gap-3 p-3 rounded-[10px] border border-[var(--glass-border)]">
              <div className="skeleton w-16 h-[90px] shrink-0" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="skeleton h-3.5 w-3/4" />
                <div className="skeleton h-2.5 w-1/2" />
                <div className="skeleton h-1.5 w-full mt-6" />
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-6">
          {[5, 5].map((rows, c) => (
            <div key={c} className="glass-card p-5 space-y-4">
              <div className="skeleton h-4 w-32" />
              {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="skeleton h-2.5 w-24" />
                  <div className="skeleton h-2.5" style={{ width: `${100 - i * 15}%` }} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
