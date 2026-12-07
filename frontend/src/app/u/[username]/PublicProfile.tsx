'use client';

import Link from 'next/link';
import { useI18n } from '@/i18n/I18nProvider';

/** What a person opening someone's shared profile link sees: the card and a way to get one. */
export function PublicProfile({ username, cardId }: { username: string; cardId: string }) {
  const { t, locale } = useI18n();
  const title = t('publicProfile.title', { name: username });
  return (
    <main className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] flex flex-col items-center justify-center gap-6 px-4 py-10">
      <h1 className="text-xl sm:text-2xl font-bold font-heading text-center">{title}</h1>
      {/* eslint-disable-next-line @next/next/no-img-element -- an SVG from our own API */}
      <img
        src={`/api/card/${cardId}.svg${locale === 'es' ? '?lang=es' : ''}`}
        alt={title}
        width={640}
        height={230}
        className="w-full max-w-[640px] h-auto rounded-[16px] shadow-[var(--glass-shadow-lg)]"
      />
      <div className="flex flex-col items-center gap-2 text-center">
        <Link href="/" className="btn-primary">
          {t('publicProfile.cta')}
        </Link>
        <p className="text-xs text-[var(--text-muted)] max-w-sm">{t('publicProfile.hint')}</p>
      </div>
    </main>
  );
}
