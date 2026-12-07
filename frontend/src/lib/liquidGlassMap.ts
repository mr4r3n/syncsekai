/**
 * Displacement map for the liquid glass effect (pure math, no DOM).
 * One pixel per CSS px. Each pixel stores in R/G where the backdrop is sampled
 * from: inward near the edge (bevel) plus a slight zoom towards the center.
 * Used by components/LiquidGlass.tsx; checked by scripts/check-glass-map.mjs.
 */

export interface GlassMap {
  /** RGBA bytes, width * height * 4. */
  data: Uint8ClampedArray<ArrayBuffer>;
  /** feDisplacementMap scale (2 * max displacement). */
  scale: number;
  zoom: number;
  bevel: number;
  bendMax: number;
}

/** Zoom towards the center: 0.06 for square-ish elements, 0.02 for very wide ones (bars). */
export function glassZoom(width: number, height: number): number {
  const aspect = Math.max(width, height) / Math.max(1, Math.min(width, height));
  if (aspect <= 1.5) return 0.06;
  if (aspect >= 6) return 0.02;
  return 0.06 - ((aspect - 1.5) / 4.5) * 0.04;
}

/** Signed distance to a rounded rectangle centered at the origin (negative inside). */
function roundedRectDistance(px: number, py: number, halfW: number, halfH: number, radius: number): number {
  const qx = Math.abs(px) - halfW + radius;
  const qy = Math.abs(py) - halfH + radius;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  return outside + Math.min(Math.max(qx, qy), 0) - radius;
}

export function buildGlassMap(width: number, height: number, cssRadius: number): GlassMap {
  const minSide = Math.min(width, height);
  const bevel = 0.22 * minSide;
  // With the real radius the normal jumps on the diagonals and seams show from the corners.
  const radius = Math.min(Math.max(cssRadius, bevel), minSide / 2);
  const zoom = glassZoom(width, height);
  let bendMax = 0.3 * bevel;
  // The image must never fold onto itself (stripes): d(sample)/dx = 1 - zoom - 2*bendMax/bevel stays > 0.3.
  if (1 - zoom - (2 * bendMax) / bevel <= 0.3) bendMax = ((0.69 - zoom) * bevel) / 2;
  console.assert(1 - zoom - (2 * bendMax) / bevel > 0.3, 'liquid glass map folds onto itself');

  const max = bendMax + zoom * (Math.max(width, height) / 2) || 1;
  const halfW = width / 2;
  const halfH = height / 2;
  const data = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - halfH;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - halfW;
      const d = roundedRectDistance(px, py, halfW, halfH, radius);
      let nx = roundedRectDistance(px + 0.5, py, halfW, halfH, radius) - roundedRectDistance(px - 0.5, py, halfW, halfH, radius);
      let ny = roundedRectDistance(px, py + 0.5, halfW, halfH, radius) - roundedRectDistance(px, py - 0.5, halfW, halfH, radius);
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const u = Math.min(Math.max(-d / (bevel || 1), 0), 1);
      const bend = bendMax * (1 - u) * (1 - u);
      const sx = -nx * bend - px * zoom;
      const sy = -ny * bend - py * zoom;
      const i = (y * width + x) * 4;
      data[i] = 128 + (sx / max) * 127;
      data[i + 1] = 128 + (sy / max) * 127;
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  return { data, scale: 2 * max, zoom, bevel, bendMax };
}
