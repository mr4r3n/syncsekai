/**
 * Check that the public cover endpoint cannot be used to fill the disk or to make
 * the server hammer AniList, Kitsu and Jikan.
 *
 *     npx ts-node -T scripts/check-cover-requests.ts
 *
 * Exercises the REAL CoversController with the real key and CDN checks of
 * CoversService and fake disk/network methods. It touches neither.
 */
import assert from 'node:assert/strict';
import { CoversController, isAnilistBanner } from '../src/modules/covers/covers.controller';
import { CoversService } from '../src/modules/covers/covers.service';

let downloads = 0;
let lookups = 0;
const service = Object.create(CoversService.prototype) as CoversService;
Object.assign(service, {
  getFilePath: () => null,
  downloadAndSaveCover: async () => { downloads++; return null; },
  fetchAndCacheOnDemand: async () => { lookups++; return null; },
});
const controller = new CoversController(service);

function call(key: string, ip: string, fallback?: string, title?: string) {
  let location = '';
  const res: any = {
    redirect: (url: string) => { location = url; },
    status: () => ({ send: () => { location = 'status'; } }),
  };
  const req: any = { headers: {}, socket: { remoteAddress: ip } };
  return controller.getCover(key, title, fallback, req, res).then(() => location);
}

async function main() {
  const cdn = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg';

  await call('../../etc/passwd', '203.0.113.1', cdn);
  await call('anything_at_all', '203.0.113.1', cdn);
  assert.equal(downloads + lookups, 0, 'keys the app never builds are not downloaded');

  for (let i = 0; i < 150; i++) await call(`al_${i}`, '203.0.113.2', cdn);
  assert.equal(downloads, 150, 'covers not on disk yet are fetched, up to the limit');
  const over = await call('al_999', '203.0.113.2', cdn);
  assert.equal(over, cdn, 'over the limit the browser goes to the CDN itself');
  assert.equal(downloads, 150, 'and the server downloads nothing more');

  await call('al_1000', '203.0.113.3', cdn);
  assert.equal(downloads, 151, 'the limit is per visitor');

  await call('title_0123456789abcdef', '203.0.113.4');
  assert.equal(lookups, 1, 'title keys still resolve on demand');

  // Light-novel titles run past 200 characters; they must still get their cover.
  const longTitle = await call('al_2000', '203.0.113.5', undefined, 'x'.repeat(230));
  assert.notEqual(longTitle, 'status', 'a long title hint is cut, not rejected');
  assert.equal(lookups, 2, 'and the cover is still looked up');

  console.log('OK: cover requests are limited to real keys and a per-visitor budget');
}

// Banners: only AniList's banner of that same anime may be saved under its id.
const banner = 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg';
assert.ok(isAnilistBanner(banner, 21));
assert.ok(!isAnilistBanner(banner, 2), 'another anime id');
assert.ok(isAnilistBanner('https://s4.anilist.co/file/anilistcdn/media/anime/banner/4181.jpg', 4181), 'older banners have no hash');
assert.ok(!isAnilistBanner('https://s4.anilist.co/file/anilistcdn/media/anime/banner/41810.jpg', 4181), 'a longer id is another anime');
assert.ok(!isAnilistBanner('https://s4.anilist.co/file/anilistcdn/media/anime/banner/4181xjpg', 4181), 'the dot is literal');
assert.ok(!isAnilistBanner(banner.replace('/banner/', '/cover/large/'), 21), 'a cover is not a banner');
assert.ok(!isAnilistBanner(banner.replace('https:', 'http:'), 21));
assert.ok(!isAnilistBanner('https://evil.example/file/anilistcdn/media/anime/banner/21-x.jpg', 21));
assert.ok(!isAnilistBanner('https://s4.anilist.co:8443/file/anilistcdn/media/anime/banner/21-x.jpg', 21));

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
