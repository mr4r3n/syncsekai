'use client';

import { useEffect, useId, useRef } from 'react';
import { buildGlassMap } from '@/lib/liquidGlassMap';

/**
 * Refractive "liquid glass" layer: an SVG displacement filter applied to what is behind it
 * (backdrop-filter: url(#…)). It is a sibling behind the content, not its parent, so menus inside
 * the bars keep positioning against the page. The map depends on the size, so a ResizeObserver
 * rebuilds it (the bars change width when the sidebar collapses). Chromium only; elsewhere the
 * CSS keeps a plain blur (.liquid-glass-sheet in globals.css).
 */

// shortcut: only Chromium renders url() inside backdrop-filter; userAgentData exists only there. Upgrade if Firefox/Safari add it.
function refractionSupported(): boolean {
  return 'userAgentData' in navigator && CSS.supports('backdrop-filter', 'url(#a) blur(1px)');
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Three displacements (×1.04, ×1, ×0.96), one per channel, blended with screen: a slight chromatic aberration. */
const CHANNELS: Array<[number, string]> = [
  [1.04, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0'],
  [1, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0'],
  [0.96, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'],
];

function svgEl(name: string, attrs: Record<string, string | number>) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function fillFilter(filter: SVGFilterElement, width: number, height: number, radius: number) {
  const map = buildGlassMap(width, height, radius);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(map.data, width, height), 0, 0);

  filter.replaceChildren(
    svgEl('feImage', { href: canvas.toDataURL(), x: 0, y: 0, width, height, preserveAspectRatio: 'none', result: 'map' }),
  );
  CHANNELS.forEach(([factor, matrix], i) => {
    filter.appendChild(
      svgEl('feDisplacementMap', {
        in: 'SourceGraphic',
        in2: 'map',
        scale: map.scale * factor,
        xChannelSelector: 'R',
        yChannelSelector: 'G',
        result: `d${i}`,
      }),
    );
    filter.appendChild(svgEl('feColorMatrix', { in: `d${i}`, type: 'matrix', values: matrix, result: `c${i}` }));
  });
  filter.appendChild(svgEl('feBlend', { in: 'c0', in2: 'c1', mode: 'screen', result: 'rg' }));
  filter.appendChild(svgEl('feBlend', { in: 'rg', in2: 'c2', mode: 'screen' }));
}

export function LiquidGlassSheet({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = `lg-${useId().replace(/:/g, '')}`;

  useEffect(() => {
    const node = ref.current;
    if (!node || !refractionSupported()) return;

    const svg = svgEl('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
    const filter = svgEl('filter', {
      id,
      x: 0,
      y: 0,
      width: '100%',
      height: '100%',
      'color-interpolation-filters': 'sRGB',
    }) as SVGFilterElement;
    svg.appendChild(filter);
    document.body.appendChild(svg);

    let last = '';
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0];
      const width = Math.round(box ? box.inlineSize : node.offsetWidth);
      const height = Math.round(box ? box.blockSize : node.offsetHeight);
      if (width < 8 || height < 8) return; // hidden on mobile
      const radius = Math.round(parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0);
      const key = `${width}x${height}r${radius}`;
      if (key === last) return;
      last = key;
      fillFilter(filter, width, height, radius);
      node.style.setProperty('--lg-filter', `url(#${id})`);
    });
    observer.observe(node);

    return () => {
      observer.disconnect();
      node.style.removeProperty('--lg-filter');
      svg.remove();
    };
  }, [id]);

  return <div ref={ref} aria-hidden="true" className={`liquid-glass-sheet ${className}`} />;
}
