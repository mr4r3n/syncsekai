// Checks the liquid glass displacement map: centered, and the image never folds
// onto itself (that is what draws stripes). Run: node scripts/check-glass-map.mjs
import assert from 'node:assert/strict';
import { buildGlassMap } from '../src/lib/liquidGlassMap.ts';

const cases = [
  [36, 36, 6], // icon button
  [120, 36, 6], // button
  [320, 36, 6], // search box
  [384, 480, 8], // notification tray
  [230, 345, 0], // catalog cover
  [1200, 64, 0], // bar
  [2300, 200, 0], // catalog topbar + header sheet
  [20, 20, 999], // pill / circle
];

for (const [w, h, r] of cases) {
  const map = buildGlassMap(w, h, r);
  const px = (x, y) => (y * w + x) * 4;
  const disp = (v) => map.scale * (v / 255 - 0.5);

  // Center barely moves.
  const c = px(Math.floor(w / 2), Math.floor(h / 2));
  assert.ok(Math.abs(map.data[c] - 128) <= 2 && Math.abs(map.data[c + 1] - 128) <= 2, `${w}x${h}: center not neutral`);

  // Sampled position must strictly increase along every row and column.
  for (let y = 0; y < h; y++) {
    let prev = -Infinity;
    for (let x = 0; x < w; x++) {
      const at = x + disp(map.data[px(x, y)]);
      assert.ok(at > prev, `${w}x${h}r${r}: row ${y} folds at x=${x}`);
      prev = at;
    }
  }
  for (let x = 0; x < w; x++) {
    let prev = -Infinity;
    for (let y = 0; y < h; y++) {
      const at = y + disp(map.data[px(x, y) + 1]);
      assert.ok(at > prev, `${w}x${h}r${r}: column ${x} folds at y=${y}`);
      prev = at;
    }
  }
}
console.log(`check-glass-map: ${cases.length} sizes OK`);
