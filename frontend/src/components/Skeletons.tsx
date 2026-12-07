'use client';

import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/I18nProvider';

/**
 * Pieces for loading placeholders in the shape of each view (the shimmer is `.skeleton` in globals.css).
 * Each page builds its own skeleton from them, following its real layout.
 */

/** One shimmering block, hidden from screen readers. */
export function Bone({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

/** The skeleton's box, laid out like the view; screen readers hear only "loading". */
export function SkeletonStatus({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label ?? t('common.loading')}</span>
      {children}
    </div>
  );
}

/** Icon box, title and subtitle at the top of a card. */
export function SkeletonCardHeader({ icon = true }: { icon?: boolean }) {
  return (
    <div className="flex items-center gap-3.5">
      {icon && <Bone className="w-10 h-10 shrink-0" />}
      <div className="flex-1 space-y-2">
        <Bone className="h-4 w-40 max-w-full" />
        <Bone className="h-3 w-64 max-w-full" />
      </div>
    </div>
  );
}

/** A glass card with its header and whatever body the view has. */
export function SkeletonCard({
  children,
  icon = true,
  className = 'p-6 sm:p-7 space-y-6',
}: {
  children?: ReactNode;
  icon?: boolean;
  className?: string;
}) {
  return (
    <div className={`glass-card ${className}`}>
      <SkeletonCardHeader icon={icon} />
      {children}
    </div>
  );
}

/** A bordered row: label and description on the left, a control (switch, value) on the right. */
export function SkeletonToggleRow() {
  return (
    <div className="p-4 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-4">
      <div className="flex-1 space-y-2">
        <Bone className="h-3 w-36 max-w-full" />
        <Bone className="h-2.5 w-60 max-w-full" />
      </div>
      <Bone className="w-12 h-6 rounded-full shrink-0" />
    </div>
  );
}

/** A form field: its label and the input. */
export function SkeletonField() {
  return (
    <div className="space-y-1.5">
      <Bone className="h-3 w-24" />
      <Bone className="h-10 w-full" />
    </div>
  );
}

/** A row of a list: an avatar or thumbnail, two lines of text and a pill on the right. */
export function SkeletonListRow({ thumb = 'w-8 h-8', className = 'py-3' }: { thumb?: string; className?: string }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {thumb && <Bone className={`${thumb} shrink-0`} />}
      <div className="flex-1 min-w-0 space-y-2">
        <Bone className="h-3 w-2/3" />
        <Bone className="h-2.5 w-1/3" />
      </div>
      <Bone className="h-5 w-16 rounded-full shrink-0" />
    </div>
  );
}

/** A table: the header and some rows, one block per cell. */
export function SkeletonTable({ cols, rows = 5 }: { cols: number; rows?: number }) {
  const grid = { gridTemplateColumns: `repeat(${cols}, minmax(4rem, 1fr))` };
  return (
    <div className="overflow-hidden">
      <div className="grid gap-4 px-4 py-3 border-b border-[var(--border-subtle)]" style={grid}>
        {Array.from({ length: cols }, (_, c) => (
          <Bone key={c} className="h-2.5 w-16" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-4 px-4 py-4 border-b border-[var(--border-subtle)] last:border-0 items-center" style={grid}>
          {Array.from({ length: cols }, (_, c) => (
            <Bone key={c} className={`h-3 ${c === 0 ? 'w-full' : c === cols - 1 ? 'w-12 justify-self-end' : 'w-3/4'}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** A conversation: an avatar and a message bubble per message. */
export function SkeletonThread({ messages = 3 }: { messages?: number }) {
  return (
    <div className="space-y-6">
      {Array.from({ length: messages }, (_, i) => (
        <div key={i} className="flex items-start gap-3">
          <Bone className="w-8 h-8 shrink-0" />
          <div className="flex-1 space-y-2">
            <Bone className="h-3 w-32" />
            <div className="p-4 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
              <Bone className="h-3 w-full" />
              <Bone className="h-3 w-5/6" />
              {i % 2 === 0 && <Bone className="h-3 w-1/2" />}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** A page of the dashboard: its title band and a few cards (the shape every page starts with). */
export function SkeletonPage() {
  return (
    <>
      <div className="px-4 sm:px-6 md:px-8 py-4 border-b border-[var(--glass-border)] space-y-2">
        <Bone className="h-5 w-48" />
        <Bone className="h-3 w-72 max-w-full" />
      </div>
      <div className="px-4 sm:px-6 md:px-8 py-8 space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="glass-card p-4 sm:p-5 space-y-4">
              <Bone className="h-8 w-16" />
              <Bone className="h-3 w-24" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <SkeletonCard className="p-6 space-y-4 lg:col-span-7">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonListRow key={i} />
            ))}
          </SkeletonCard>
          <SkeletonCard className="p-6 space-y-4 lg:col-span-5">
            <Bone className="h-3 w-full" />
            <Bone className="h-3 w-4/5" />
            <Bone className="h-3 w-2/3" />
          </SkeletonCard>
        </div>
      </div>
    </>
  );
}

/** The whole dashboard before the session is checked: menu, top bar and a page. */
export function SkeletonShell({ label }: { label?: string }) {
  return (
    <SkeletonStatus label={label} className="min-h-screen bg-[var(--bg-app)] flex">
      <div className="hidden md:flex w-[260px] shrink-0 flex-col border-r border-[var(--glass-border)]">
        <div className="h-16 px-4 flex items-center gap-3 border-b border-[var(--glass-border)]">
          <Bone className="w-8 h-8" />
          <Bone className="h-4 w-28" />
        </div>
        <div className="p-3 space-y-2.5">
          {Array.from({ length: 9 }, (_, i) => (
            <Bone key={i} className="h-8 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <div className="h-16 px-5 sm:px-8 flex items-center justify-between border-b border-[var(--glass-border)]">
          <Bone className="h-4 w-40" />
          <Bone className="w-8 h-8 rounded-full" />
        </div>
        <SkeletonPage />
      </div>
    </SkeletonStatus>
  );
}
