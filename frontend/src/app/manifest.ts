import type { MetadataRoute } from 'next';

/**
 * Lets browsers install SyncSekai as an app (/manifest.webmanifest). The icons go through
 * /site-icon, so an icon uploaded in Site Settings is used here too.
 * shortcut: the name is fixed, not the one set in Site Settings; read it from the backend if anyone renames the site.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SyncSekai',
    short_name: 'SyncSekai',
    description: 'Sync anime from Plex, Jellyfin & Emby to AniList, MyAnimeList and Kitsu.',
    id: '/',
    start_url: '/catalog',
    scope: '/',
    display: 'standalone',
    background_color: '#09090b',
    theme_color: '#09090b',
    icons: [
      { src: '/apple-touch-icon.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcuts: [
      { name: 'Catalog', url: '/catalog' },
      { name: 'History', url: '/history' },
    ],
  };
}
