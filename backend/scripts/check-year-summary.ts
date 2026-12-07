/**
 * Check the year in review (Wrapped) and the public stats card.
 *
 *     npx ts-node -T scripts/check-year-summary.ts
 */
import assert from 'node:assert/strict';
import { DEFAULT_EPISODE_MINUTES, MediaInfo, mediaIdResolver, summarizeYear } from '../src/modules/history/year-summary';
import { renderStatsCard } from '../src/modules/history/stats-card';

const at = (d: string) => new Date(`${d}T20:00:00Z`);
const rows = [
  { showTitle: 'Frieren', seasonNumber: 1, episodeNumber: 1, viewedAt: at('2026-03-01') },
  { showTitle: 'Frieren', seasonNumber: 1, episodeNumber: 1, viewedAt: at('2026-03-01') }, // repeated webhook
  { showTitle: 'Frieren', seasonNumber: 1, episodeNumber: 2, viewedAt: at('2026-03-02') },
  { showTitle: 'frieren ', seasonNumber: 1, episodeNumber: 30, viewedAt: at('2026-03-03') }, // second cour range
  { showTitle: 'Unmapped Show', seasonNumber: 1, episodeNumber: 1, viewedAt: at('2026-07-10') },
];
const mappings = [
  { plexTitle: 'Frieren', plexSeason: 1, episodeStart: 1, episodeEnd: 28, anilistMediaId: 100, isGlobal: true },
  { plexTitle: 'Frieren', plexSeason: 1, episodeStart: 1, episodeEnd: 28, anilistMediaId: 1, isGlobal: false },
  { plexTitle: 'Frieren', plexSeason: 1, episodeStart: 29, episodeEnd: null, anilistMediaId: 2, isGlobal: false },
];
const media = new Map<number, MediaInfo>([
  [1, { title: 'Frieren', genres: ['Adventure', 'Fantasy'], studio: 'Madhouse', duration: 25, cover: null }],
  [2, { title: 'Frieren 2', genres: ['Fantasy'], studio: 'Madhouse', duration: null, cover: null, totalEpisodes: 1 }],
]);

const mediaIdOf = mediaIdResolver(mappings);
assert.equal(mediaIdOf(rows[0]), 1, "the user's own mapping wins over a global one");
assert.equal(mediaIdOf(rows[3]), 2, 'the episode range holding the episode');
assert.equal(mediaIdOf(rows[4]), null);
// A season without its own mapping does not borrow season 1's anime; "<title> S<n>" mappings count.
const seasons = mediaIdResolver([
  { plexTitle: 'Slime 300', plexSeason: 1, episodeStart: 1, episodeEnd: null, anilistMediaId: 10, isGlobal: false },
  { plexTitle: 'Enen S3', plexSeason: 1, episodeStart: 1, episodeEnd: null, anilistMediaId: 30, isGlobal: false },
]);
const ep = (showTitle: string, seasonNumber: number) => ({ showTitle, seasonNumber, episodeNumber: 1, viewedAt: at('2026-03-01') });
assert.equal(seasons(ep('Slime 300', 1)), 10);
assert.equal(seasons(ep('Slime 300', 2)), null, 'season 2 is not more episodes of season 1');
assert.equal(seasons(ep('enen', 3)), 30, 'the "<title> S3" mapping');

const s = summarizeYear(2026, rows, mediaIdOf, media);
assert.equal(s.plays, 5);
assert.equal(s.episodes, 4, 'a repeated episode counts once');
assert.equal(s.shows, 3);
assert.equal(s.minutes, 25 + 25 + DEFAULT_EPISODE_MINUTES * 2, 'unknown lengths count as a usual episode');
assert.equal(s.estimatedEpisodes, 2);
assert.equal(s.longestStreak, 3);
assert.equal(s.activeDays, 4);
assert.deepEqual(s.busiestMonth, { month: 2, episodes: 3 });
assert.deepEqual(s.genres[0], { name: 'Fantasy', count: 3 }, 'genres weigh by episodes watched');
assert.deepEqual(s.studios, [{ name: 'Madhouse', count: 3 }]);
assert.equal(s.topAnime[0].title, 'Frieren');
assert.equal(s.topAnime[0].episodes, 2);
assert.deepEqual(s.byWeekday, [1, 1, 0, 0, 1, 0, 1], 'Monday first: Mon 2 Mar, Tue 3 Mar, Fri 10 Jul, Sun 1 Mar');
assert.equal(s.lastDay, '2026-07-10');
assert.equal(s.lastRun, 1, 'the run ending on the last day, not the longest');
assert.equal(s.completed, 1, 'only Frieren 2 has all its (known) episodes watched');
assert.deepEqual(s.firstAnime, { title: 'Frieren', date: '2026-03-01' });

const empty = summarizeYear(2026, [], () => null, new Map());
assert.equal(empty.episodes, 0);
assert.equal(empty.busiestMonth, null);
assert.equal(empty.firstAnime, null);

const base = { avatar: null, background: null, month: new Date(Date.UTC(2026, 11, 1)), monthEpisodes: 3, monthMinutes: 75, totalEpisodes: 10, totalShows: 4 };
const svg = renderStatsCard({ ...base, username: `<script>&"x'`, favorite: null }, 'es');
assert.ok(!svg.includes('<script>'), 'user text is escaped');
assert.ok(svg.includes('&lt;script&gt;&amp;&quot;x&apos;'));
assert.ok(svg.includes('Aún no has visto nada') && svg.includes('este mes') && svg.includes('diciembre de 2026'));
assert.ok(svg.includes('@font-face'), 'the fonts are embedded');
assert.ok(!/href="(?!data:)/.test(svg), 'nothing is loaded from outside the image');
const withFav = renderStatsCard({ ...base, username: 'a', favorite: { title: 'Sousou no Frieren: The Journey Continues Forever', cover: null } }, 'en');
assert.ok(withFav.includes('Favorite of the month'.toUpperCase()) && withFav.includes('Sousou no Frieren:'));

console.log('check-year-summary: OK');
