'use client';

import { useEffect, useRef } from 'react';

/** How far from a card the cursor still tilts it, in card sizes (width sideways, height up/down). */
const RANGE = 0.5;
const MAX_TILT_DEG = 5;
const MAX_SHIFT_PX = 24;

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * Showcase effect of the catalog grid: cards near the cursor lean towards it and the reflection on
 * their glass drifts the other way. Off with touch or reduced motion (the reflection stays still).
 */
export function useShowcaseTilt() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let raf = 0;
    let pt: [number, number] | null = null;
    const tilted = new Set<HTMLElement>();

    // Same timing as the approved mock-up: quick follow while tilted, slow ease back to flat.
    const flatten = (card: HTMLElement) => {
      card.style.transition = 'transform .35s ease-out, box-shadow .2s';
      card.style.transform = '';
      card.style.willChange = '';
      const glass = card.querySelector<HTMLElement>('[data-showcase-reflection]');
      if (glass) glass.style.transform = 'scaleX(-1)';
      tilted.delete(card);
    };

    const update = () => {
      raf = 0;
      grid.querySelectorAll<HTMLElement>('[data-showcase-card]').forEach((card) => {
        if (!pt) return tilted.has(card) && flatten(card);
        const r = card.getBoundingClientRect();
        const outX = Math.max(r.left - pt[0], 0, pt[0] - r.right) / r.width;
        const outY = Math.max(r.top - pt[1], 0, pt[1] - r.bottom) / r.height;
        const k = Math.max(0, 1 - Math.max(outX, outY) / RANGE);
        if (k === 0) return tilted.has(card) && flatten(card);
        const nx = clamp((pt[0] - (r.left + r.width / 2)) / (r.width / 2)) * k;
        const ny = clamp((pt[1] - (r.top + r.height / 2)) / (r.height / 2)) * k;
        card.style.transition = 'transform .08s linear, box-shadow .2s';
        // A layer of its own only while tilted (32 permanent layers cost memory and scroll time).
        card.style.willChange = 'transform';
        card.style.transform = `perspective(900px) rotateY(${(nx * MAX_TILT_DEG).toFixed(2)}deg) rotateX(${(-ny * MAX_TILT_DEG).toFixed(2)}deg)`;
        const glass = card.querySelector<HTMLElement>('[data-showcase-reflection]');
        if (glass) glass.style.transform = `translate(${(-nx * MAX_SHIFT_PX).toFixed(1)}px, ${(-ny * MAX_SHIFT_PX).toFixed(1)}px) scaleX(-1)`;
        tilted.add(card);
      });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const onMove = (e: PointerEvent) => {
      pt = [e.clientX, e.clientY];
      schedule();
    };
    const onLeave = () => {
      pt = null;
      schedule();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', schedule);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      tilted.forEach(flatten);
    };
  }, []);

  return ref;
}
