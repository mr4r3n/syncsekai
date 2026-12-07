'use client';

import React from 'react';
import {
  Image as ImageIcon,
  HardDrive,
  Link as LinkIcon,
  Unlink,
} from 'lucide-react';

interface MediaKpiCardsProps {
  loading: boolean;
  totalFiles: number;
  totalSizeFormatted: string;
  totalLinked: number;
  totalOrphans: number;
  t: (key: string, values?: any) => string;
}

export function MediaKpiCards({
  loading,
  totalFiles,
  totalSizeFormatted,
  totalLinked,
  totalOrphans,
  t,
}: MediaKpiCardsProps) {
  return (
    <>
        {/* KPI CARDS (4 columns on desktop). Labels never wrap: two tiles share a row on phones. */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="glass-card p-4 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[var(--text-muted)]">
              <span className="min-w-0 truncate font-semibold uppercase tracking-normal sm:tracking-wider font-mono" title={t('admin.totalFiles')}>{t('admin.totalFiles')}</span>
              <ImageIcon className="w-4 h-4 shrink-0 text-sky-400" />
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)] font-heading">
              {loading ? <div className="skeleton h-8 w-16 rounded" /> : totalFiles}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{t('admin.cachedImagesOnDisk')}</p>
          </div>

          <div className="glass-card p-4 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[var(--text-muted)]">
              <span className="min-w-0 truncate font-semibold uppercase tracking-normal sm:tracking-wider font-mono" title={t('admin.diskSpace')}>{t('admin.diskSpace')}</span>
              <HardDrive className="w-4 h-4 shrink-0 text-purple-400" />
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)] font-heading">
              {loading ? <div className="skeleton h-8 w-24 rounded" /> : totalSizeFormatted}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{t('admin.webpOptimisedUsage')}</p>
          </div>

          <div className="glass-card p-4 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[var(--text-muted)]">
              <span className="min-w-0 truncate font-semibold uppercase tracking-normal sm:tracking-wider font-mono" title={t('admin.inActiveUse')}>{t('admin.inActiveUse')}</span>
              <LinkIcon className="w-4 h-4 shrink-0 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold text-emerald-400 font-heading">
              {loading ? <div className="skeleton h-8 w-16 rounded" /> : totalLinked}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{t('admin.linkedToMappings')}</p>
          </div>

          <div className="glass-card p-4 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[var(--text-muted)]">
              <span className="min-w-0 truncate font-semibold uppercase tracking-normal sm:tracking-wider font-mono" title={t('admin.orphanedUnused')}>{t('admin.orphanedUnused')}</span>
              <Unlink className="w-4 h-4 shrink-0 text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-amber-400 font-heading">
              {loading ? <div className="skeleton h-8 w-16 rounded" /> : totalOrphans}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{t('admin.residualFiles')}</p>
          </div>
        </div>
    </>
  );
}
