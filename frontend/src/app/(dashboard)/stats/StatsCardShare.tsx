'use client';

import { useEffect, useRef, useState } from 'react';
import { Share2, Copy, Upload } from 'lucide-react';
import { api, StatsCardSettings } from '@/lib/api';
import { Switch } from '@/components/Switch';
import { useI18n } from '@/i18n/I18nProvider';
import { useToast } from '@/components/ToastProvider';

const BACKGROUNDS: StatsCardSettings['background'][] = ['anime', 'custom', 'none'];
const FORMATS = ['profile', 'markdown', 'anilist', 'bbcode', 'html', 'image'] as const;
type Format = (typeof FORMATS)[number];
// Names of formats are the same in every language.
const FORMAT_NAMES: Partial<Record<Format, string>> = { markdown: 'Markdown', anilist: 'AniList', bbcode: 'BBCode', html: 'HTML' };

/** Public stats card (SVG or PNG image, and a public profile page that previews it): off until the user switches it on. */
export function StatsCardShare() {
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [card, setCard] = useState<StatsCardSettings | null>(null);
  const [saving, setSaving] = useState(false);
  // Bumped after each change so the preview is fetched again instead of served from the browser cache.
  const [version, setVersion] = useState(() => Date.now());
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.history.getCard().then(setCard).catch(() => {});
  }, []);

  const save = async (action: () => Promise<StatsCardSettings>) => {
    setSaving(true);
    try {
      setCard(await action());
      setVersion((v) => v + 1);
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) save(() => api.history.uploadCardImage(file));
  };

  const id = card?.id;
  const origin = window.location.origin;
  const lang = locale === 'es' ? '?lang=es' : '';
  const svg = id ? `${origin}/api/card/${id}.svg${lang}` : '';
  const png = id ? `${origin}/api/card/${id}.png${lang}` : '';
  const profile = id && card ? `${origin}/u/${card.username}${lang}` : '';
  const preview = id ? `${svg}${svg.includes('?') ? '&' : '?'}v=${version}` : '';
  // One snippet per place it goes; images link to the public profile. PNG where SVG is not shown.
  const snippets: Record<Format, string> = {
    profile,
    markdown: `[![SyncSekai](${svg})](${profile})`,
    anilist: `[img(${png})](${profile})`,
    bbcode: `[url=${profile}][img]${png}[/img][/url]`,
    html: `<a href="${profile}"><img src="${svg}" alt="SyncSekai" width="640"></a>`,
    image: png,
  };
  const [format, setFormat] = useState<Format>('profile');
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(t('statsCard.copied'), 'success');
    } catch {
      showToast(t('statsCard.copyFailed'), 'error');
    }
  };

  return (
    <section className="glass-card p-4 sm:p-7 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[6px] bg-[var(--nav-active-bg)] border border-[var(--nav-active-border)] flex items-center justify-center shrink-0">
            <Share2 className="w-5 h-5 text-[var(--accent-text)]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold font-heading">{t('statsCard.title')}</h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">{t('statsCard.description')}</p>
          </div>
        </div>
        <Switch
          checked={!!id}
          onChange={(on) => save(() => api.history.setCard(on))}
          disabled={!card || saving}
          ariaLabel={t('statsCard.title')}
        />
      </div>

      {id && card && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,640px)_1fr] items-start">
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG from our own API, no optimisation to gain */}
          <img
            src={preview}
            alt={t('statsCard.previewAlt')}
            width={640}
            height={230}
            className={`w-full h-auto rounded-[16px] transition-opacity ${saving ? 'opacity-50' : ''}`}
          />
          <div className="space-y-4 min-w-0">
            <div className="space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">{t('statsCard.background')}</span>
              {/* One row of options on every width; the upload button gets its own row on phones instead of wrapping half-way. */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
              <div role="radiogroup" aria-label={t('statsCard.background')} className="flex gap-1 p-0.5 rounded-[8px] border border-[var(--glass-border)]">
                {BACKGROUNDS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={card.background === b}
                    disabled={saving}
                    onClick={() => (b === 'custom' && !card.hasImage ? fileInput.current?.click() : save(() => api.history.setCardBackground(b)))}
                    className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-[6px] text-xs whitespace-nowrap border transition-colors ${
                      card.background === b
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-[var(--nav-active-border)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {t(`statsCard.bg_${b}`)}
                  </button>
                ))}
              </div>
                <button type="button" className="btn-secondary justify-center" disabled={saving} onClick={() => fileInput.current?.click()}>
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  {card.hasImage ? t('statsCard.changeImage') : t('statsCard.uploadImage')}
                </button>
                <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} />
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{t('statsCard.backgroundHint')}</p>
            </div>
            <div className="space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">{t('statsCard.share')}</span>
              <div role="radiogroup" aria-label={t('statsCard.share')} className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-0.5 rounded-[8px] border border-[var(--glass-border)]">
                {FORMATS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={format === f}
                    onClick={() => setFormat(f)}
                    className={`px-2 py-1.5 rounded-[6px] text-xs whitespace-nowrap border transition-colors ${
                      format === f
                        ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border-[var(--nav-active-border)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {FORMAT_NAMES[f] ?? t(`statsCard.fmt_${f}`)}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <code className="flex-1 min-w-0 truncate text-xs font-mono px-3 py-2 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  {snippets[format]}
                </code>
                <button type="button" className="btn-secondary shrink-0" onClick={() => copy(snippets[format])} aria-label={t('statsCard.copy')}>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{t(`statsCard.use_${format}`)}</p>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{t('statsCard.privacy')}</p>
          </div>
        </div>
      )}
    </section>
  );
}
