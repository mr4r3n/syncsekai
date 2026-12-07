'use client';

import React, { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { api } from '@/lib/api';

/**
 * Title tester: which anime a scrobble of a server title would sync to, and why, without
 * writing anything. Useful before watching, to catch a wrong automatic match.
 */
export function MappingsResolveTester({ t }: { t: (key: string, params?: any) => string }) {
  const [title, setTitle] = useState('');
  const [season, setSeason] = useState('1');
  const [episode, setEpisode] = useState('1');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState('');

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError('');
    try {
      setResult(await api.mappings.resolve(title.trim(), season, episode));
    } catch (err: any) {
      setResult(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="glass-card px-4 py-3 group/tester">
      <summary className="flex items-center gap-2 cursor-pointer text-sm font-bold text-[var(--text-primary)] select-none">
        <FlaskConical className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
        {t('mappings.testerTitle')}
        <span className="text-xs font-normal text-[var(--text-muted)] hidden sm:inline">— {t('mappings.testerHint')}</span>
      </summary>

      <form onSubmit={run} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex-1 min-w-[200px] text-xs text-[var(--text-secondary)]">
          {t('mappings.testerShowTitle')}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className="glass-input w-full text-xs mt-1"
            placeholder="Frieren"
          />
        </label>
        <label className="w-20 text-xs text-[var(--text-secondary)]">
          {t('mappings.testerSeason')}
          <input type="number" min={1} value={season} onChange={(e) => setSeason(e.target.value)} className="glass-input w-full text-xs mt-1" />
        </label>
        <label className="w-20 text-xs text-[var(--text-secondary)]">
          {t('mappings.testerEpisode')}
          <input type="number" min={1} value={episode} onChange={(e) => setEpisode(e.target.value)} className="glass-input w-full text-xs mt-1" />
        </label>
        <button type="submit" className="btn-primary" disabled={busy || !title.trim()}>
          {busy ? t('common.loading') : t('mappings.testerRun')}
        </button>
      </form>

      <div aria-live="polite">
        {error && <p className="mt-3 text-xs text-[var(--status-danger)]">{error}</p>}
        {result && (
          <div className="mt-3 flex items-center gap-3 text-xs">
            {result.coverImage && (
              <img src={result.coverImage} alt="" className="w-9 h-12 rounded-[var(--radius-sm)] object-cover border border-[var(--border-subtle)]" />
            )}
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-[var(--text-primary)]">
                {result.anilistMediaId
                  ? t('mappings.testerResult', { title: result.anilistTitle || `#${result.anilistMediaId}`, episode: result.trackerEpisode })
                  : t('mappings.testerNoResult')}
              </p>
              <p className="text-[var(--text-secondary)]">{t(`mappings.testerVia${result.via}`)}</p>
              {result.held && result.via !== 'OUT_OF_RANGE' && (
                <p className="text-[var(--status-warning)]">{t('mappings.testerHeld')}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
