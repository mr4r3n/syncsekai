'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Clock, Copy, Info, RefreshCw, Tv, User } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';
import { useI18n } from '@/i18n/I18nProvider';
import { Bone, SkeletonListRow, SkeletonStatus } from '@/components/Skeletons';

/**
 * The administrator's inbox: failed syncs grouped by user, anime and tracker, with the likely
 * cause. Read only: it says what is wrong and whose it is; what a user has to do (link an account
 * again) reaches that user on their own, as a notification and a red dot (common/http/tracker-reauth.ts).
 */
type Cause = 'LOGIN_REJECTED' | 'ACCESS_REFUSED' | 'NOT_FOUND' | 'RATE_LIMITED' | 'PROVIDER_ERROR' | 'BAD_REQUEST' | 'NOT_RECORDED' | 'OTHER';

interface Group {
  id: string;
  username: string;
  showTitle: string;
  seasonNumber: number;
  tracker: 'AniList' | 'MAL' | 'Kitsu';
  cause: Cause;
  state: 'PENDING' | 'RESOLVED';
  pendingEpisodes: number[];
  resolvedEpisodes: number[];
  firstAt: string;
  lastAt: string;
  userNotified: boolean;
  sampleError: string | null;
}
interface Health {
  tracker: 'AniList' | 'MAL' | 'Kitsu';
  state: 'OK' | 'FAILING';
  cause: Cause | null;
  recentFailures: number;
  lastFailureAt: string | null;
  lastSuccessAt: string | null;
}
interface Inbox {
  trackers: Health[];
  groups: Group[];
  counts: { pending: number; resolved: number };
}

// Literal keys (not built from the cause) so the i18n check sees every one of them.
const CAUSE_TEXT: Record<Cause, { label: string; hint: string }> = {
  LOGIN_REJECTED: { label: 'admin.inboxCauseLoginRejected', hint: 'admin.inboxHintLoginRejected' },
  ACCESS_REFUSED: { label: 'admin.inboxCauseAccessRefused', hint: 'admin.inboxHintAccessRefused' },
  NOT_FOUND: { label: 'admin.inboxCauseNotFound', hint: 'admin.inboxHintNotFound' },
  RATE_LIMITED: { label: 'admin.inboxCauseRateLimited', hint: 'admin.inboxHintRateLimited' },
  PROVIDER_ERROR: { label: 'admin.inboxCauseProviderError', hint: 'admin.inboxHintProviderError' },
  BAD_REQUEST: { label: 'admin.inboxCauseBadRequest', hint: 'admin.inboxHintBadRequest' },
  NOT_RECORDED: { label: 'admin.inboxCauseNotRecorded', hint: 'admin.inboxHintNotRecorded' },
  OTHER: { label: 'admin.inboxCauseOther', hint: 'admin.inboxHintOther' },
};

const TRACKER_STYLE: Record<string, string> = {
  AniList: 'bg-sky-500/10 border-sky-500/30 text-sky-600 dark:text-sky-400',
  MAL: 'bg-blue-600/10 border-blue-500/30 text-blue-700 dark:text-blue-300',
  Kitsu: 'bg-orange-500/10 border-orange-500/30 text-orange-700 dark:text-orange-400',
};
const TRACKER_NAME: Record<string, string> = { AniList: 'AniList', MAL: 'MyAnimeList', Kitsu: 'Kitsu' };

/** [3,4,5,9] -> "3–5, 9" */
function episodeRanges(list: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
    out.push(j > i ? `${list[i]}–${list[j]}` : `${list[i]}`);
    i = j + 1;
  }
  return out.join(', ');
}

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export function FailureInbox() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'PENDING' | 'RESOLVED'>('PENDING');
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setInbox(await api.admin.getFailureInbox());
    } catch (e) {
      showToast((e instanceof Error && e.message) || t('admin.loadFailuresError'), 'error');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // First load: the spinner is already on. Not through load(), which sets state itself.
  useEffect(() => {
    let alive = true;
    api.admin
      .getFailureInbox()
      .then((r) => alive && setInbox(r))
      .catch((e) => alive && showToast((e instanceof Error && e.message) || t('admin.loadFailuresError'), 'error'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(id);
      showToast(t('admin.errorMessageCopied'), 'success');
      setTimeout(() => setCopied(null), 2500);
    });
  };

  if (loading && !inbox) {
    return (
      <SkeletonStatus label={t('admin.loadingFailures')} className="space-y-5">
        {/* Explanation, the two tabs and one card per failing series. */}
        <Bone className="h-14 w-full" />
        <div className="flex gap-2">
          <Bone className="h-9 w-28" />
          <Bone className="h-9 w-28" />
        </div>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="glass-card border border-[var(--glass-border)] rounded-[8px] p-4 space-y-3">
            <SkeletonListRow className="" thumb="w-10 h-14" />
            <div className="flex gap-1.5">
              {Array.from({ length: 4 }, (_, e) => (
                <Bone key={e} className="h-6 w-10" />
              ))}
            </div>
          </div>
        ))}
      </SkeletonStatus>
    );
  }
  if (!inbox) return null;

  const failing = inbox.trackers.filter((x) => x.state === 'FAILING');
  const shown = inbox.groups.filter((g) => g.state === tab);

  return (
    <div className="space-y-5">
      <div className="p-4 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] flex items-start gap-3 shadow-sm">
        <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">{t('admin.inboxIntro')}</p>
      </div>

      {/* A tracker that fails for everyone: explains a wall of identical errors at a glance */}
      {failing.length > 0 ? (
        failing.map((x) => (
          <div key={x.tracker} role="alert" className="p-4 rounded-[6px] border border-rose-500/30 bg-rose-500/10 text-xs flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 leading-relaxed">
              <p className="font-semibold text-[var(--text-primary)]">
                {t('admin.inboxTrackerFailing', { tracker: TRACKER_NAME[x.tracker], n: x.recentFailures })}
              </p>
              <p className="text-[var(--text-secondary)]">
                {x.cause ? t(CAUSE_TEXT[x.cause].hint) : ''} {t('admin.inboxLastFailure', { when: when(x.lastFailureAt) })}
                {x.lastSuccessAt ? ` · ${t('admin.inboxLastSuccess', { when: when(x.lastSuccessAt) })}` : ''}
              </p>
            </div>
          </div>
        ))
      ) : (
        <div className="p-3 rounded-[6px] border border-emerald-500/25 bg-emerald-500/5 text-xs text-[var(--text-secondary)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
          <span>{t('admin.inboxTrackersOk')}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex items-center gap-2 text-xs font-semibold" role="tablist">
          {(['PENDING', 'RESOLVED'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`px-3.5 py-2 rounded-[6px] border border-[var(--border-subtle)] cursor-pointer transition-colors ${tab === k ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'}`}
            >
              {k === 'PENDING' ? t('admin.inboxPending', { n: inbox.counts.pending }) : t('admin.inboxResolved', { n: inbox.counts.resolved })}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => load()} disabled={loading} className="btn-secondary text-xs py-2 px-3.5 flex items-center gap-2 cursor-pointer">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t('common.refresh')}</span>
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="py-14 flex flex-col items-center gap-3 text-center border border-[var(--border-subtle)] rounded-[8px] bg-[var(--glass-bg)] p-6">
          <CheckCircle2 className="w-8 h-8 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{tab === 'PENDING' ? t('admin.inboxNothingPending') : t('admin.inboxNothingResolved')}</h2>
          <p className="text-xs text-[var(--text-muted)] max-w-sm">{t('admin.inboxWindow')}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((g) => {
            const episodes = tab === 'PENDING' ? g.pendingEpisodes : g.resolvedEpisodes.length ? g.resolvedEpisodes : g.pendingEpisodes;
            return (
              <li key={g.id} className="glass-card border border-[var(--glass-border)] rounded-[8px] p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                      <Tv className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      <span className="break-words">{g.showTitle}</span>
                      {g.seasonNumber > 1 && <span className="text-[var(--text-muted)] font-mono text-xs">T{g.seasonNumber}</span>}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-mono text-[var(--text-muted)] flex-wrap">
                      <span className="inline-flex items-center gap-1"><User className="w-3 h-3" aria-hidden="true" />{g.username}</span>
                      <span>{t('admin.inboxEpisodes', { n: episodes.length })}: {episodeRanges(episodes)}</span>
                      <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" aria-hidden="true" />{when(g.lastAt)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border ${TRACKER_STYLE[g.tracker]}`}>{TRACKER_NAME[g.tracker]}</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300">
                      {t(CAUSE_TEXT[g.cause].label)}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {t(CAUSE_TEXT[g.cause].hint)}
                  {g.cause === 'LOGIN_REJECTED' && ` ${g.userNotified ? t('admin.inboxUserNotified') : t('admin.inboxUserNotNotified')}`}
                  {tab === 'PENDING' && g.resolvedEpisodes.length > 0 && ` ${t('admin.inboxPartlyFixed', { n: g.resolvedEpisodes.length })}`}
                </p>

                {g.sampleError && (
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] max-w-full">
                    <p className="font-mono text-[11px] text-[var(--text-muted)] break-words leading-snug">{g.sampleError}</p>
                    <button
                      type="button"
                      onClick={() => copy(g.id, g.sampleError!)}
                      className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors shrink-0 cursor-pointer"
                      title={t('admin.copyErrorMessage')}
                      aria-label={t('admin.copyErrorMessage')}
                    >
                      {copied === g.id ? <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
