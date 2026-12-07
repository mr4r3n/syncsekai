'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useToast } from '@/components/ToastProvider';
import { useI18n } from '@/i18n/I18nProvider';
import { maskWebhookUrl } from '@/lib/maskSecret';
import { RevealToggle } from '@/components/RevealToggle';
import {
  Server,
  BookOpen,
  Edit2,
  Unplug,
  ChevronDown,
  RefreshCw,
  Check,
  Loader2,
  Zap,
  Play,
  Copy,
} from 'lucide-react';

interface PlexConnectionCardProps {
  hubData: any;
  isPlexConnected: boolean;
  openServers: Record<string, boolean>;
  setOpenServers: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setShowServerModal: (show: boolean) => void;
  setShowPlexModal: (show: boolean) => void;
  loadHubData: (silent?: boolean) => Promise<void>;
  availableLibraries: any[];
  selectedLibraries: string[];
  refreshingLibraries: boolean;
  savingLibraries: boolean;
  handleRefreshLibraries: () => void;
  handleSaveLibraries: () => void;
  handleToggleLibrary: (titleOrId: string) => void;
  setShowTesterModal: (show: boolean) => void;
}

export function PlexConnectionCard({
  hubData,
  isPlexConnected,
  openServers,
  setOpenServers,
  setShowServerModal,
  setShowPlexModal,
  loadHubData,
  availableLibraries,
  selectedLibraries,
  refreshingLibraries,
  savingLibraries,
  handleRefreshLibraries,
  handleSaveLibraries,
  handleToggleLibrary,
  setShowTesterModal,
}: PlexConnectionCardProps) {
  const { showToast } = useToast();
  const { t } = useI18n();
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [webhookRevealed, setWebhookRevealed] = useState(false);

  const handleDisconnectPlex = async () => {
    if (!confirm(t('connections.confirmDisconnectPlex'))) return;
    try {
      await api.plex.disconnect();
      showToast(t('connections.plexDisconnected'), 'info');
      loadHubData();
    } catch (err: any) {
      showToast(`${t('connections.disconnectPlexError')} ` + err.message, 'error');
    }
  };

  const getDisplayWebhookUrl = () => {
    if (hubData?.webhookUrl && !hubData.webhookUrl.includes('localhost') && !hubData.webhookUrl.includes('127.0.0.1')) {
      return hubData.webhookUrl;
    }
    if (typeof window !== 'undefined' && window.location.origin) {
      const token = hubData?.webhookToken || hubData?.plex?.webhookToken;
      if (token) {
        return `${window.location.origin}/api/plex/webhook/${token}`;
      }
    }
    return hubData?.webhookUrl || 'https://syncsekai.com/api/plex/webhook/whk_live_...';
  };

  const copyWebhookUrl = () => {
    const url = getDisplayWebhookUrl();
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedWebhook(true);
    showToast(t('connections.webhookCopied'), 'success');
    setTimeout(() => setCopiedWebhook(false), 2500);
  };

  return (
    <div className="glass-card card-sin-borde-movil p-4 sm:p-7 flex flex-col gap-3.5 sm:gap-6">
      {/* Cabecera Plex */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <img
            src="/plex.svg"
            alt="Plex"
            width={44}
            height={44}
            className="w-11 h-11 rounded-[6px] shadow-md shrink-0 object-contain"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base font-bold text-[var(--text-primary)] font-heading">1. Plex Media Server</h2>
              <span className={isPlexConnected ? 'badge-status-success' : 'badge-pill'}>
                {isPlexConnected ? `● ${t('connections.connected')}` : t('connections.notConnected')}
              </span>
              {hubData?.plex?.needsReconnection && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30 animate-pulse">
                  ⚠ {t('connections.relink')}
                </span>
              )}
            </div>
            <div className="text-xs text-[var(--text-muted)] font-mono mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              {isPlexConnected ? (
                <>
                  <span>{t('connections.server')}: <strong className="text-[var(--text-primary)] font-semibold">{hubData.plex?.serverName || 'Plex'}</strong></span>
                  <span className="hidden sm:inline opacity-40">•</span>
                  <span className="break-all opacity-80 select-all">{hubData.plex?.serverUrl || 'Local Server'}</span>
                </>
              ) : (
                <span>{t('connections.noServerLinked')}</span>
              )}
            </div>
          </div>
        </div>

        {/* Collapsed on mobile: when card is closed only name
            and status are needed; buttons are part of expanded content,
            and uncollapsed they wrapped into two disjointed rows. */}
        <div
          className={`grid grid-cols-2 md:flex md:items-center gap-2 md:gap-2.5 md:flex-wrap ${
            openServers.plex ? 'grid' : 'hidden'
          }`}
        >
          <Link
            href="/docs?section=plex"
            className="btn-secondary text-xs"
            title={t('connections.plexGuideWebhook')}
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('connections.guide')}</span>
          </Link>

          {isPlexConnected && (
            <button
              onClick={() => setShowServerModal(true)}
              className="btn-secondary text-xs"
              title={t('connections.changeServer')}
            >
              <Server className="w-3.5 h-3.5 text-[#e5a00d]" />
              <span>{t('connections.changeServer')}</span>
            </button>
          )}

          <button
            onClick={() => setShowPlexModal(true)}
            className="btn-secondary text-xs"
          >
            <Edit2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>{isPlexConnected ? t('connections.relinkAccount') : t('connections.linkServer')}</span>
          </button>

          {isPlexConnected && (
            <button
              onClick={handleDisconnectPlex}
              className="btn-danger btn-icon w-full md:w-auto"
              title={t('connections.disconnectServer')}
            >
              <Unplug className="w-4 h-4 text-rose-400" />
            </button>
          )}
        </div>
      </div>

      {/* On mobile body collapses; button describes action. */}
      <button
        type="button"
        onClick={() =>
          setOpenServers((prev) => ({ ...prev, plex: !prev.plex }))
        }
        aria-expanded={!!openServers.plex}
        className="md:hidden -mt-0.5 w-full flex items-center justify-center gap-1.5 py-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        <span>
          {openServers.plex
            ? t('connections.hideDetails')
            : t('connections.showDetails')}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-200 ${
            openServers.plex ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Collapse animates via grid row height: from 0fr to 1fr.
          Only way to animate to intrinsic content height without
          hardcoded measurements, which vary depending on library count.
          On desktop container reverts to normal block without animation. */}
      <div
        className={`grid md:block transition-[grid-template-rows,margin-top] duration-300 ease-out ${
          openServers.plex
            ? 'grid-rows-[1fr]'
            : 'grid-rows-[0fr] -mt-3.5 md:mt-0'
        }`}
      >
        <div className="overflow-hidden md:overflow-visible">
          <div className="flex flex-col gap-6">
      {/* State when Plex is not connected */}
      {!isPlexConnected && (
        <div className="p-6 rounded-[6px] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center space-y-2">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{t('connections.noPlexLinked')}{' '}<strong className="text-[var(--text-primary)]">&quot;{t('connections.linkServer')}&quot;</strong>{' '}{t('connections.noPlexLinkedRest')}</p>
        </div>
      )}

      {/* Plex Categories to Monitor */}
      {isPlexConnected && (
        <div className="space-y-3 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                <span>{t('connections.librariesToMonitor')}</span>
                {/*
                  When Plex does not respond, categories list arrives empty and
                  counter showed "(1 of 0 selected)": your saved selection
                  against a list of zero. With no libraries to tally,
                  it displays saved count directly.
                */}
                <span className="font-mono font-semibold text-[var(--text-muted)]">
                  {availableLibraries.length > 0
                    ? t('connections.librariesSelectedCount', { selected: selectedLibraries.length, total: availableLibraries.length })
                    : selectedLibraries.length > 0
                      ? t('connections.librariesSavedNoConnection', { count: selectedLibraries.length })
                      : ''}
                </span>
              </div>
              <p className="text-[11.5px] text-[var(--text-secondary)]">{t('connections.librariesToMonitorDesc')}</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleRefreshLibraries}
                disabled={refreshingLibraries}
                className="btn-secondary"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingLibraries ? 'animate-spin' : ''}`} />
                <span>{t('connections.refresh')}</span>
              </button>

              <button
                onClick={handleSaveLibraries}
                disabled={savingLibraries}
                className="btn-primary"
              >
                {savingLibraries ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{t('connections.saveSelection')}</span>
              </button>
            </div>
          </div>

          {/* Libraries Grid */}
          {availableLibraries.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 pt-1">
              {availableLibraries.map((lib) => {
                const isSelected = selectedLibraries.includes(lib.title);
                return (
                  <div
                    key={lib.key || lib.title}
                    onClick={() => handleToggleLibrary(lib.title)}
                    className={`p-3.5 rounded-[6px] border cursor-pointer transition-all flex items-start gap-3 select-none ${
                      isSelected
                        ? 'border-[var(--nav-active-border)] bg-[var(--nav-active-bg)] shadow-sm'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-80 hover:opacity-100 hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-[4px] mt-0.5 flex items-center justify-center border transition-colors shrink-0 ${
                        isSelected
                          ? 'bg-[var(--btn-primary-bg)] border-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold'
                          : 'border-[var(--border-strong)] bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-bold truncate ${isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}>
                          {lib.title}
                        </span>
                        <span className="badge-pill">
                          {['show', 'tvshows'].includes(lib.type) ? t('connections.badgeSeriesTv') : ['movie', 'movies'].includes(lib.type) ? t('connections.badgeMovies') : t('connections.badgeLibrary')}
                        </span>
                      </div>
                      {lib.path && (
                        <p className="text-[10px] text-[var(--text-muted)] font-mono truncate">{lib.path}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 rounded-[6px] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center">
              <p className="text-xs text-[var(--text-secondary)]">
                {t('connections.noLibrariesDetected')}
              </p>
            </div>
          )}

          {/* Webhook Privado Box */}
          <div className="p-4 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] space-y-2 mt-4">
            {/* Wraps as whole blocks on narrow screens instead of breaking a link in two. */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs [&_span]:whitespace-nowrap">
              <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>{t('connections.privateWebhookUrl')}</span>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href="/docs?section=plex"
                  className="text-amber-400 hover:underline text-xs flex items-center gap-1 font-medium"
                  title={t('connections.viewDetailedGuide')}
                >
                  <BookOpen className="w-3 h-3" />
                  <span>{t('connections.webhookGuide')}</span>
                </Link>

                <button
                  onClick={() => setShowTesterModal(true)}
                  className="text-[var(--accent-text)] hover:underline text-xs flex items-center gap-1 font-medium cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{t('connections.testWithSimulator')}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                readOnly
                value={webhookRevealed ? getDisplayWebhookUrl() : maskWebhookUrl(getDisplayWebhookUrl())}
                className="flex-1 min-w-0 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] px-3 py-2 text-xs font-mono text-[var(--text-primary)] outline-none select-all"
              />
              <RevealToggle revealed={webhookRevealed} onToggle={() => setWebhookRevealed((v) => !v)} />
              <button
                onClick={copyWebhookUrl}
                className="btn-secondary"
              >
                {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWebhook ? t('connections.copied') : t('connections.copy')}</span>
              </button>
            </div>

            <p className="text-[11px] text-[var(--text-muted)]">
              {t('connections.plexWebhookHint')}
            </p>
          </div>
        </div>
      )}
          </div>
        </div>
      </div>
    </div>
  );
}
