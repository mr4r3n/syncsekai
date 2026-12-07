/**
 * Check the catalog card warnings (pending mapping, last scrobble failed or held).
 *
 *     npx ts-node -T scripts/check-catalog-warnings.ts
 */
import assert from 'node:assert/strict';
import { withCatalogWarnings } from '../src/modules/catalog/catalog-warnings';

const m = (p: any) => ({ plexTitle: 'Show', plexSeason: 1, anilistMediaId: 1, malMediaId: null, isApproved: true, ...p });
const h = (p: any) => ({ showTitle: 'Show', seasonNumber: 1, anilistStatus: 'SUCCESS', malStatus: 'SKIPPED', kitsuStatus: 'SKIPPED', errorMessage: null, ...p });
const codes = (r: any) => (r.warnings || []).map((w: any) => w.code);

let [a, b]: any[] = withCatalogWarnings([{ anilistId: 1 }, { anilistId: 2 }], [m({ isApproved: false })], []);
assert.deepEqual(codes(a), ['PENDING_MAPPING']);
assert.equal(b.warnings, undefined, 'a card with nothing wrong gets no field');

// Only the newest scrobble of the show counts: an old failure fixed later is not a warning.
[a] = withCatalogWarnings([{ anilistId: 1 }], [m({})], [h({}), h({ anilistStatus: 'FAILED', errorMessage: 'old' })]);
assert.deepEqual(codes(a), []);
[a] = withCatalogWarnings([{ anilistId: 1 }], [m({})], [h({ anilistStatus: 'FAILED', errorMessage: 'boom' }), h({})]);
assert.deepEqual(a.warnings, [{ code: 'SYNC_FAILED', detail: 'boom' }]);

// Held (pending approval / out of range) and matched case-insensitively, season 1 by default.
[a] = withCatalogWarnings([{ anilistId: 1 }], [m({ plexTitle: 'SHOW ' })], [h({ seasonNumber: null, anilistStatus: 'PENDING', errorMessage: 'held' })]);
assert.deepEqual(codes(a), ['SYNC_HELD']);

// Another season's scrobble does not leak; a MAL-only card is matched by its MAL id.
[a] = withCatalogWarnings([{ anilistId: 1 }], [m({})], [h({ seasonNumber: 2, anilistStatus: 'FAILED' })]);
assert.deepEqual(codes(a), []);
[a] = withCatalogWarnings([{ malId: 9 }], [m({ anilistMediaId: null, malMediaId: 9, isApproved: false })], []);
assert.deepEqual(codes(a), ['PENDING_MAPPING']);

// Two ranges pending for the same anime: one warning, not two.
[a] = withCatalogWarnings([{ anilistId: 1 }], [m({ isApproved: false }), m({ isApproved: false, plexSeason: 2 })], []);
assert.deepEqual(codes(a), ['PENDING_MAPPING']);

console.log('OK: catalog warnings come from pending mappings and the newest scrobble of each show.');
