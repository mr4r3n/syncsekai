import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import en from '@/i18n/locales/en.json';
import es from '@/i18n/locales/es.json';
import { PublicProfile } from './PublicProfile';

/**
 * Public profile: syncsekai.com/u/<username>. Shared on Discord, WhatsApp, X… the link preview shows
 * the stats card (PNG, since those previews do not show SVG). Only exists while the card is on.
 */

type Props = { params: Promise<{ username: string }>; searchParams: Promise<{ lang?: string }> };

const backend = () =>
  process.env.INTERNAL_BACKEND_URL || (process.env.NODE_ENV === 'production' ? 'http://backend:4000' : 'http://127.0.0.1:4000');

async function findCard(username: string): Promise<{ username: string; cardId: string } | null> {
  try {
    // Not cached: switching the card off has to take the page down at once.
    const res = await fetch(`${backend()}/api/card/user/${encodeURIComponent(username)}`, { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ username }, { lang }] = await Promise.all([params, searchParams]);
  const card = await findCard(username);
  if (!card) return { robots: { index: false, follow: false } };
  // Previews are built by bots without a language: ?lang=es (in the link the app gives) picks Spanish.
  const text = (lang === 'es' ? es : en).publicProfile;
  const title = text.title.replace('{name}', card.username);
  const description = text.description.replace('{name}', card.username);
  const image = `/api/card/${card.cardId}.png${lang === 'es' ? '?lang=es' : ''}`;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { type: 'profile', siteName: 'SyncSekai', title, description, url: `/u/${card.username}`, images: [{ url: image, width: 1280, height: 460, alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function PublicProfilePage({ params }: Props) {
  const card = await findCard((await params).username);
  if (!card) notFound();
  return <PublicProfile username={card.username} cardId={card.cardId} />;
}
