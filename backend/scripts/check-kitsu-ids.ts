/**
 * Check that the Kitsu entry comes from the MAL/AniList id, not from the title.
 *
 *     npx ts-node -T scripts/check-kitsu-ids.ts
 *
 * Runs the REAL KitsuService.findByExternalIds with Kitsu's answers faked (axios is
 * replaced); it touches neither the database nor the network.
 *
 * Searching by title returns the first season for every sequel, so "Clevatess II"
 * synced on "Clevatess" (season 1).
 *
 * And the mapping search's Kitsu fallback (AniList found nothing): its results carry the AniList and
 * MAL ids Kitsu knows, never the Kitsu id in AniList's place. "Shiotaio no Sato-san" only found Kitsu
 * 51012, and the mapping was saved as "AniList #51012" (real AniList 209502, MAL 63754).
 */
import assert from 'node:assert/strict';
import axios from 'axios';
import { KitsuService } from '../src/modules/kitsu/kitsu.service';
import { MappingsService } from '../src/modules/mappings/mappings.service';

// Kitsu mappings: MAL 100 -> Kitsu 7 (season 2); AniList 200 -> Kitsu 8; nothing else.
const kitsuMappings: Record<string, { id: string; title: string }> = {
  'myanimelist/anime:100': { id: '7', title: 'Show Season 2' },
  'anilist/anime:200': { id: '8', title: 'Other Show' },
};
const requested: string[] = [];
// Kitsu's text search, as it answered on 4 Nov 2026 (trimmed): 51012 knows its AniList and MAL
// entries, 99 (a made-up obscure show) knows none.
const textSearch = {
  data: [
    { id: '51012', attributes: { canonicalTitle: 'Shiotaiou no Satou-san ga Ore ni dake Amai' }, relationships: { mappings: { data: [{ type: 'mappings', id: '354421' }, { type: 'mappings', id: '354718' }] } } },
    { id: '99', attributes: { canonicalTitle: 'Unknown Elsewhere' }, relationships: { mappings: { data: [] } } },
  ],
  included: [
    { id: '354421', type: 'mappings', attributes: { externalSite: 'anilist/anime', externalId: '209502' } },
    { id: '354718', type: 'mappings', attributes: { externalSite: 'myanimelist/anime', externalId: '63754' } },
  ],
};
(axios as any).get = async (url: string) => {
  if (url.includes('filter[text]=')) {
    assert.ok(url.includes('include=mappings'), 'the search asks for the external ids in the same request');
    return { data: textSearch };
  }
  const site = /filter\[externalSite\]=([^&]+)/.exec(url)?.[1];
  const id = /filter\[externalId\]=(\d+)/.exec(url)?.[1];
  requested.push(`${site}:${id}`);
  const hit = kitsuMappings[`${site}:${id}`];
  return { data: { data: hit ? [{}] : [], included: hit ? [{ type: 'anime', id: hit.id, attributes: { canonicalTitle: hit.title } }] : [] } };
};

async function main() {
  const kitsu = new KitsuService({} as any, {} as any, {} as any);

  assert.deepEqual(await kitsu.findByExternalIds(100, 200), { kitsuId: 7, title: 'Show Season 2' }, 'MAL id first');
  assert.deepEqual(requested, ['myanimelist/anime:100']);

  assert.deepEqual(await kitsu.findByExternalIds(999, 200), { kitsuId: 8, title: 'Other Show' }, 'AniList id when MAL has no mapping');
  assert.equal(await kitsu.findByExternalIds(999, 998), null, 'nothing found: no guess');
  assert.equal(await kitsu.findByExternalIds(null, undefined), null);

  requested.length = 0;
  await kitsu.findByExternalIds(100, null);
  assert.deepEqual(requested, [], 'a found entry is cached');

  // --- the mapping search, when AniList finds nothing ---
  const [satou, unknown] = await kitsu.searchAnime('Shiotaio no Sato-san');
  assert.equal(satou.kitsuId, 51012);
  assert.equal(satou.anilistId, 209502);
  assert.equal(satou.malId, 63754);
  assert.equal(unknown.anilistId, null, 'no AniList entry known: none, not a guess');

  const mappings = new MappingsService({} as any, { searchAnime: async () => [] } as any, kitsu, {} as any);
  const [first, second] = await mappings.searchRemoteTitles('Shiotaio no Sato-san');
  assert.equal(first.source, 'kitsu');
  assert.equal(first.id, 209502, 'the AniList id is AniList\'s, not Kitsu 51012');
  assert.equal(first.idMal, 63754);
  assert.equal(first.kitsuId, 51012);
  assert.equal(second.id, null, 'unknown on AniList: no AniList id at all');
  assert.equal(second.kitsuId, 99);

  console.log('OK: Kitsu entries come from the MAL/AniList id (season-exact), cached, never guessed; a Kitsu search result carries the real AniList/MAL ids');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
