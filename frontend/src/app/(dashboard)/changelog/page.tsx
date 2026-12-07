'use client';

import { useEffect, useState } from 'react';
import { CircleFadingArrowUp, ChevronLeft, ChevronRight, ThumbsUp, ThumbsDown } from 'lucide-react';
import { api } from '@/lib/api';
import { Topbar } from '@/components/Topbar';
import { useSidebar } from '@/components/SidebarProvider';
import { useI18n } from '@/i18n/I18nProvider';
import { useToast } from '@/components/ToastProvider';

interface Release {
  version: string;
  date: string;
  changes: { en: string; es: string }[];
}

const PER_PAGE = 15;

/** What changed in each version. The "SyncSekai was updated" notification opens it at #v<version>. */
export default function ChangelogPage() {
  const { t, locale } = useI18n();
  const { isCollapsed } = useSidebar();
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [highlight, setHighlight] = useState('');
  const { showToast } = useToast();
  // Likes and dislikes per change ("<version>#<index>"): the user's own and everyone's totals.
  const [votes, setVotes] = useState<{ mine: Record<string, number>; counts: Record<string, { up: number; down: number }> }>({
    mine: {},
    counts: {},
  });

  useEffect(() => {
    api.changelog.getVotes().then(setVotes).catch(() => {});
  }, []);

  const vote = async (key: string, value: 1 | -1) => {
    try {
      // Pressing the same thumb again takes the vote back.
      setVotes(await api.changelog.vote(key, votes.mine[key] === value ? 0 : value));
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  useEffect(() => {
    api.changelog
      .get()
      .then((list: Release[]) => {
        setReleases(list);
        // Coming from the notification: open the page holding that version and scroll to it.
        const wanted = decodeURIComponent(window.location.hash.replace(/^#v/, ''));
        const index = list.findIndex((r) => r.version === wanted);
        if (index >= 0) {
          setPage(Math.floor(index / PER_PAGE) + 1);
          setHighlight(wanted);
          requestAnimationFrame(() => document.getElementById(`v${wanted}`)?.scrollIntoView({ block: 'start' }));
        }
      })
      .catch((e: any) => setError(e.message));
  }, []);

  const totalPages = Math.max(1, Math.ceil((releases?.length ?? 0) / PER_PAGE));
  const shown = (releases ?? []).slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const goTo = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0 });
  };
  const latestVersion = releases?.[0]?.version;
  const dateLocale = locale === 'es' ? 'es-ES' : 'en-GB';
  // Consecutive versions of the same month share one dot on the timeline.
  const monthGroups: { key: string; label: string; releases: Release[] }[] = [];
  for (const r of shown) {
    const key = r.date.slice(0, 7);
    let group = monthGroups[monthGroups.length - 1];
    if (!group || group.key !== key) {
      const label = new Date(`${key}-15T12:00:00`).toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' });
      group = { key, label, releases: [] };
      monthGroups.push(group);
    }
    group.releases.push(r);
  }
  const formatDate = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });

  return (
    <div
      className={`min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] transition-all duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] ${
        isCollapsed ? 'md:pl-[72px]' : 'md:pl-[260px]'
      }`}
    >
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar rootLabel={t('navigation.preferences')} currentLabel={t('changelog.title')} />

        <main className="w-full px-4 sm:px-6 md:px-8 py-8 space-y-6 min-w-0">
          <header className="space-y-1">
            <h1 className="text-xl font-bold font-heading flex items-center gap-2">
              <CircleFadingArrowUp className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
              {t('changelog.title')}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">{t('changelog.subtitle')}</p>
          </header>

          {error && <p className="text-sm text-[var(--status-danger)]">{error}</p>}
          {!releases && !error && <p className="text-xs font-mono text-[var(--text-muted)]">{t('common.loading')}</p>}

          {/* Timeline: a dot per month on the line, a speech bubble per version hanging off it. */}
          <div className="relative max-w-4xl">
            <div aria-hidden="true" className="absolute left-[7px] top-2 bottom-2 w-px bg-[var(--text-muted)] opacity-30" />
            {monthGroups.map((group) => (
              <section key={group.key} className="relative pb-6 last:pb-0">
                <h2 className="relative flex items-center gap-3 mb-3">
                  <span
                    aria-hidden="true"
                    className="w-[15px] h-[15px] rounded-full border-2 border-[var(--accent-primary)] bg-[var(--bg-app)] shrink-0"
                  />
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    {group.label}
                  </span>
                </h2>
                <ol className="space-y-3">
                  {group.releases.map((r) => (
                    <li key={r.version} id={`v${r.version}`} className="relative pl-8 scroll-mt-24">
                      <span
                        aria-hidden="true"
                        className="absolute left-[4px] top-4 w-[7px] h-[7px] rounded-full bg-[var(--text-muted)]"
                      />
                      <article
                        className={`relative rounded-[10px] border border-[var(--glass-border)] bg-[var(--bg-surface)] shadow-sm px-4 py-3 ${
                          highlight === r.version ? 'ring-2 ring-[var(--accent-primary)]/50' : ''
                        }`}
                      >
                        {/* The bubble's tail, pointing at the dot. */}
                        <span
                          aria-hidden="true"
                          className="absolute -left-[7px] top-3 w-3 h-3 rotate-45 bg-[var(--bg-surface)] border-l border-b border-[var(--glass-border)]"
                        />
                        <header className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mb-2">
                          <h3 className="text-base font-bold font-heading">{r.version}</h3>
                          {r.version === latestVersion && (
                            <span className="badge-status-success text-[10px]">{t('changelog.latest')}</span>
                          )}
                          <time dateTime={r.date} className="text-xs text-[var(--text-muted)]">
                            {formatDate(r.date)}
                          </time>
                        </header>
                        <ul className="space-y-1 text-[13px] leading-relaxed text-[var(--text-secondary)] list-disc pl-5">
                          {r.changes.map((c, j) => {
                            const text = locale === 'es' ? c.es : c.en;
                            // "Area: what changed" -> the area in bold, like a release note.
                            const cut = text.indexOf(': ');
                            return (
                              <li key={j}>
                                {cut > 0 && cut <= 20 ? (
                                  <>
                                    <strong className="font-semibold text-[var(--text-primary)]">{text.slice(0, cut)}</strong>
                                    {text.slice(cut)}
                                  </>
                                ) : (
                                  text
                                )}
                                <span className="inline-flex items-center gap-0.5 ml-2 align-middle">
                                  {([1, -1] as const).map((value) => {
                                    const key = `${r.version}#${j}`;
                                    const active = votes.mine[key] === value;
                                    const count = value === 1 ? votes.counts[key]?.up : votes.counts[key]?.down;
                                    const Icon = value === 1 ? ThumbsUp : ThumbsDown;
                                    const label = value === 1 ? t('changelog.like') : t('changelog.dislike');
                                    return (
                                      <button
                                        key={value}
                                        type="button"
                                        onClick={() => vote(key, value)}
                                        aria-pressed={active}
                                        aria-label={label}
                                        title={label}
                                        className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded-[4px] text-[11px] font-mono transition-colors cursor-pointer ${
                                          active
                                            ? value === 1
                                              ? 'text-[var(--status-success)] bg-[var(--status-success-bg)]'
                                              : 'text-[var(--status-danger)] bg-[var(--status-danger-bg)]'
                                            : 'text-[var(--text-muted)] opacity-60 hover:opacity-100 hover:bg-[var(--bg-surface-hover)]'
                                        }`}
                                      >
                                        <Icon className={`w-3 h-3 ${active ? 'fill-current' : ''}`} aria-hidden="true" />
                                        {count ? <span>{count}</span> : null}
                                      </button>
                                    );
                                  })}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </article>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>

          {totalPages > 1 && (
            <nav aria-label={t('changelog.pagination')} className="flex items-center justify-between gap-3 text-xs">
              <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => goTo(page - 1)}>
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                {t('changelog.newer')}
              </button>
              <span className="font-mono text-[var(--text-muted)]">{t('changelog.pageOf', { page, total: totalPages })}</span>
              <button type="button" className="btn-secondary" disabled={page >= totalPages} onClick={() => goTo(page + 1)}>
                {t('changelog.older')}
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </nav>
          )}
        </main>
      </div>
    </div>
  );
}
