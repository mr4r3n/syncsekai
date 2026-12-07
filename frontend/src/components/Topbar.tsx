'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ThemeToggle } from './ThemeToggle';
import { LanguageToggle } from './LanguageToggle';
import { BookOpen, Radio, Menu, Bell, Check, ExternalLink, AlertTriangle, Info, UserPlus, LifeBuoy, X, History, CheckCheck } from 'lucide-react';
import { describeNotification } from '@/lib/notifications';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSidebar } from '@/components/SidebarProvider';
import { useUnsavedChanges } from '@/components/UnsavedChangesProvider';
import { useActiveThemeEffect } from '@/lib/useActiveThemeEffect';
import { useI18n } from '@/i18n/I18nProvider';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/api';
import { useNow } from '@/lib/useNow';
import { onVisibleInterval } from '@/lib/visibleInterval';
import { Bone, SkeletonStatus } from '@/components/Skeletons';

interface TopbarProps {
  rootLabel?: string;
  currentLabel?: string;
  isAdmin?: boolean;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export function Topbar({
  rootLabel,
  currentLabel,
  isAdmin = false,
}: TopbarProps) {
  const router = useRouter();
  const { t } = useI18n();
  const now = useNow();
  const { showToast } = useToast();
  // Default values cannot come from t(): evaluated in parameter
  // scope, before hook exists.
  const rootText = rootLabel ?? t('topbar.rootConfig');
  const currentText = currentLabel ?? t('topbar.connectionsHub');
  const themeEffect = useActiveThemeEffect();
  const { toggleMobile } = useSidebar();
  const { confirmNavigation } = useUnsavedChanges();

  // Estado de Notificaciones
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchUnreadCount();
    return onVisibleInterval(fetchUnreadCount, 20000);
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const fetchUnreadCount = async () => {
    try {
      const res = await api.notifications.getUnreadCount();
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // Ignore if not logged in
    }
  };

  const handleOpenDropdown = async () => {
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState) {
      try {
        setLoading(true);
        const res = await api.notifications.get(20);
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      } catch (e) {
        console.warn('Could not load notifications:', e);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await api.notifications.markAsRead(id);
      setNotifications((prev: any[]) =>
        prev.map((n: any) => (n.id === id ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((prev: number) => Math.max(0, prev - 1));
    } catch (err) {
      console.warn('Could not mark the notification as read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      setMarkingAll(true);
      await api.notifications.markAllAsRead();
      setNotifications((prev: any[]) => prev.map((n: any) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      console.warn('Could not mark all notifications as read:', err);
    } finally {
      setMarkingAll(false);
    }
  };

  /** Dismisses notice from bell; stays in /notifications until deleted there. */
  const handleDismiss = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const aviso = notifications.find((n: any) => n.id === id);
    setNotifications((prev: any[]) => prev.filter((n: any) => n.id !== id));
    if (aviso && !aviso.isRead) setUnreadCount((prev: number) => Math.max(0, prev - 1));
    api.notifications.dismiss(id).catch((err) => console.warn('Could not dismiss the notification:', err));
  };

  const handleDismissAll = async () => {
    setNotifications([]);
    setUnreadCount(0);
    await api.notifications.dismissAll().catch((err) => console.warn('Could not clear the bell:', err));
  };

  const handleAcceptSuggestion = async (n: any, mappingId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.communityMappings.accept(mappingId);
      setNotifications((prev: any[]) => prev.filter((x: any) => x.id !== n.id));
      if (!n.isRead) setUnreadCount((prev: number) => Math.max(0, prev - 1));
      showToast(t('notif.communityAccepted'), 'success');
    } catch (err: any) {
      showToast(err?.message || t('notif.communityAcceptError'), 'error');
    }
  };

  const irA = (n: any, href: string) => {
    setIsOpen(false);
    if (!n.isRead) handleMarkAsRead(n.id);
    router.push(href);
  };

  const handleLinkClick = (href: string, e: React.MouseEvent) => {
    const allowed = confirmNavigation(href, () => {
      router.push(href);
    });
    if (!allowed) {
      e.preventDefault();
    }
  };

  const formatRelativeTime = (dateStr: string) => {
    try {
      const diff = now - new Date(dateStr).getTime();
      const mins = Math.floor(diff / 60000);
      if (mins < 1) return t('topbar.momentAgo');
      if (mins < 60) return t('topbar.minutesAgo', { mins });
      const hours = Math.floor(mins / 60);
      if (hours < 24) return t('topbar.hoursAgo', { hours });
      const days = Math.floor(hours / 24);
      return t('topbar.daysAgo', { days });
    } catch {
      return '';
    }
  };

  return (
    <header className="app-topbar h-16 border-b border-[var(--glass-border)] px-5 sm:px-8 flex items-center justify-between sticky top-0 z-30 transition-colors backdrop-blur-xl bg-[var(--glass-bg)] shadow-[0_4px_20px_rgba(0,0,0,0.04)]">
      {/* Left: Mobile Toggle & Breadcrumbs */}
      <div className="flex items-center gap-3.5 min-w-0">
        {/* Mobile Hamburger Button */}
        <button
          onClick={toggleMobile}
          className="md:hidden p-2 rounded-[6px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors focus:outline-none shrink-0 cursor-pointer"
          title={t('topbar.openMenu')}
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Breadcrumbs */}
        <div className="flex items-center gap-2.5 text-xs sm:text-sm truncate">
          {isAdmin ? (
            <span className="px-2.5 py-1 rounded-[6px] text-[10px] font-mono font-bold tracking-wider bg-rose-500/10 text-rose-400 border border-rose-500/20 shrink-0">
              ADMIN
            </span>
          ) : (
            <span className="text-[var(--text-muted)] hidden sm:inline truncate font-medium">{rootText}</span>
          )}
          <span className="text-[var(--text-muted)] opacity-50 hidden sm:inline">/</span>
          <span className="font-semibold text-[var(--text-primary)] truncate tracking-tight font-heading">{currentText}</span>
        </div>
      </div>

      {/* Right: Top Actions */}
      <div className="flex items-center gap-2.5 shrink-0">
        <Link
          href="/connections"
          onClick={(e) => handleLinkClick('/connections', e)}
          className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-[6px] text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] backdrop-blur-md hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] transition-all duration-180 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] shadow-sm cursor-pointer"
        >
          <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)]" />
          <Radio className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          <span>{t('topbar.connectionStatus')}</span>
        </Link>

        <Link
          href="/docs"
          onClick={(e) => handleLinkClick('/docs', e)}
          className="hidden md:flex items-center gap-2 px-3.5 py-2 rounded-[6px] text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] backdrop-blur-md hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] transition-all duration-180 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] shadow-sm cursor-pointer"
          title={t('topbar.documentation')}
        >
          <BookOpen className="w-3.5 h-3.5 text-[var(--brand-anilist)]" />
          <span className="hidden sm:inline">{t('topbar.documentation')}</span>
        </Link>

        {/* NOTIFICACIONES BELL DROPDOWN */}
        <div className="relative" ref={popoverRef}>
          <button
            onClick={handleOpenDropdown}
            className={`relative p-2 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] backdrop-blur-md hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] transition-all duration-180 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] shadow-sm cursor-pointer ${
              isOpen ? 'border-[var(--accent-primary)] bg-[var(--bg-surface-hover)]' : ''
            }`}
            title={t('topbar.notificationCentre')}
            aria-label={t('topbar.notifications')}
          >
            <Bell className={`w-4 h-4 ${themeEffect.isChristmas ? 'text-amber-300' : 'text-amber-400'}`} />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white font-mono font-bold text-[10px] flex items-center justify-center shadow-md animate-pulse">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* POPOVER PANEL */}
          {isOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-[8px] border border-[var(--border-strong)] bg-[var(--popover-solid-bg)] text-[var(--text-primary)] shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between bg-[var(--popover-solid-header)]">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold text-[var(--text-primary)] font-heading">
                    {t('topbar.notifications')}
                  </span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-[4px] bg-rose-500/20 text-rose-500 font-mono text-[10px] font-bold">
                      {unreadCount}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllAsRead}
                      disabled={markingAll}
                      className="text-[11px] px-2 py-1 rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title={t('topbar.markAllReadLong')}
                    >
                      <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{t('topbar.markAllRead')}</span>
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      onClick={handleDismissAll}
                      className="text-[11px] px-2 py-1 rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
                      title={t('topbar.clearBellLong')}
                    >
                      {t('topbar.clearBell')}
                    </button>
                  )}
                  <Link
                    href="/settings/notifications"
                    onClick={() => setIsOpen(false)}
                    className="text-[11px] px-2 py-1 rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
                  >
                    {t('topbar.settings')}
                  </Link>
                </div>
              </div>

              {/* Lista de Notificaciones */}
              <div className="max-h-[380px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {loading ? (
                  <SkeletonStatus label={t('topbar.loadingNotifications')} className="divide-y divide-[var(--border-subtle)]">
                    {/* Like each notification: icon and title with the time, then the message. */}
                    {Array.from({ length: 3 }, (_, i) => (
                      <div key={i} className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Bone className="w-4 h-4" />
                            <Bone className="h-3 w-32" />
                          </div>
                          <Bone className="h-2.5 w-10" />
                        </div>
                        <Bone className="h-2.5 w-full" />
                        <Bone className="h-2.5 w-2/3" />
                      </div>
                    ))}
                  </SkeletonStatus>
                ) : notifications.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[var(--text-muted)] space-y-1">
                    <Bell className="w-6 h-6 mx-auto opacity-30 text-amber-400" />
                    <p className="font-medium text-[var(--text-secondary)]">{t('topbar.inboxClear')}</p>
                    <p className="text-[10.5px]">{t('topbar.noPendingNotifications')}</p>
                  </div>
                ) : (
                  notifications.map((n) => {
                    const d = describeNotification(n, t, isAdmin);
                    const Icon =
                      d.icon === 'alert' ? AlertTriangle : d.icon === 'user' ? UserPlus : d.icon === 'ticket' ? LifeBuoy : Info;
                    const iconColor =
                      d.icon === 'alert' ? 'text-amber-400' : d.icon === 'user' ? 'text-emerald-400' : d.icon === 'ticket' ? 'text-sky-400' : 'text-blue-400';
                    const canNavigate = !!d.action;
                    return (
                      <div
                        key={n.id}
                        role={canNavigate ? 'button' : undefined}
                        tabIndex={canNavigate ? 0 : undefined}
                        onKeyDown={(e) => {
                          if (canNavigate && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            irA(n, d.action!.href);
                          }
                        }}
                        onClick={() => (canNavigate ? irA(n, d.action!.href) : handleMarkAsRead(n.id))}
                        className={`group p-3.5 text-xs transition-colors hover:bg-[var(--popover-solid-hover)] cursor-pointer flex flex-col gap-1.5 ${
                          !n.isRead ? 'bg-[var(--color-brand-primary)]/5 font-medium' : 'opacity-85'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} aria-hidden="true" />
                            <span className="font-bold text-[var(--text-primary)] truncate font-heading">{d.title}</span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[10px] text-[var(--text-muted)] font-mono">{formatRelativeTime(n.createdAt)}</span>
                            <button
                              onClick={(e) => handleDismiss(n.id, e)}
                              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                              title={t('topbar.dismiss')}
                              aria-label={t('topbar.dismiss')}
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed line-clamp-2">{d.message}</p>

                        {d.action && (
                          <div className="pt-1 flex items-center gap-2">
                            {d.acceptMappingId && (
                              <button
                                onClick={(e) => handleAcceptSuggestion(n, d.acceptMappingId!, e)}
                                className="btn-primary !px-2.5 !py-1.5 !text-xs"
                              >
                                <Check className="w-3 h-3" aria-hidden="true" />
                                <span>{t('notif.communityAccept')}</span>
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                irA(n, d.action!.href);
                              }}
                              className="px-2.5 py-1.5 rounded-[6px] text-xs font-semibold bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] flex items-center gap-1.5 transition-all cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              <span>{d.action.label}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pie: historial completo */}
              <Link
                href="/settings/notifications#historial"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 border-t border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                {t('topbar.viewAllNotifications')}
              </Link>
            </div>
          )}
        </div>

        {/* On mobile they move to side drawer: here they were two of four
            buttons squeezing page title against edge. */}
        <div className="hidden md:flex items-center gap-2.5">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
