'use client';

import { useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';

/** Which of the tracker's titles the catalog shows. Per browser, like the grid/list choice. */
export type TitleLanguage = 'default' | 'romaji' | 'english' | 'native';
export const TITLE_LANGUAGES: TitleLanguage[] = ['default', 'romaji', 'english', 'native'];

const KEY = 'syncsekai.titleLanguage';
const EVENT = 'syncsekai:title-language';

function readLanguage(): TitleLanguage {
  try {
    const v = localStorage.getItem(KEY) as TitleLanguage | null;
    return v && TITLE_LANGUAGES.includes(v) ? v : 'default';
  } catch {
    return 'default';
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function useTitleLanguage(): [TitleLanguage, (lang: TitleLanguage) => void] {
  const lang = useSyncExternalStore(subscribe, readLanguage, () => 'default' as TitleLanguage);
  const setLang = (next: TitleLanguage) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private window: the choice lasts until reload */
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [lang, setLang];
}

/** The chosen title, falling back to the tracker's default one when that language is missing. */
export function pickTitle(anime: any, lang: TitleLanguage): string {
  const chosen =
    lang === 'romaji' ? anime.romajiTitle : lang === 'english' ? anime.englishTitle : lang === 'native' ? anime.nativeTitle : null;
  return chosen || anime.title;
}

/** One marker per card with the count; the reasons in the tooltip (and for screen readers). */
export function CatalogWarningBadge({ anime, t, className = '' }: { anime: any; t: (k: string, p?: any) => string; className?: string }) {
  const warnings: { code: string; detail?: string }[] = anime.warnings || [];
  if (warnings.length === 0) return null;
  const text = warnings
    .map((w) => t(`catalog.warning${w.code}`) + (w.detail ? ` — ${w.detail}` : ''))
    .join('\n');
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[4px] text-[10px] font-bold bg-black/80 backdrop-blur-md text-amber-300 border border-amber-500/30 shadow-sm shrink-0 pointer-events-auto cursor-help ${className}`}
    >
      <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
      {warnings.length}
    </span>
  );
}
