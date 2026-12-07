'use client';

import { useI18n } from '@/i18n/I18nProvider';
import { useSidebar } from '@/components/SidebarProvider';
import { Bone, SkeletonPage, SkeletonStatus } from '@/components/Skeletons';

/**
 * Shown the moment a dashboard link is clicked. Every page is rendered on demand (the CSP nonce),
 * so without it the old page stayed frozen until the server answered; Next prefetches this
 * boundary, so it appears with no round trip while the sidebar stays in place. Each page then
 * swaps in its own skeleton while its data loads.
 */
export default function DashboardLoading() {
  const { t } = useI18n();
  const { isCollapsed } = useSidebar();
  return (
    <SkeletonStatus
      label={t('common.loading')}
      className={`min-h-screen bg-[var(--bg-app)] transition-all duration-500 ${isCollapsed ? 'md:pl-[72px]' : 'md:pl-[260px]'}`}
    >
      <div className="h-16 px-5 sm:px-8 flex items-center justify-between border-b border-[var(--glass-border)]">
        <Bone className="h-4 w-40" />
        <Bone className="w-8 h-8 rounded-full" />
      </div>
      <SkeletonPage />
    </SkeletonStatus>
  );
}
