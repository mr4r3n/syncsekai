'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ImageUp, KeyRound, CalendarDays, Loader2, Move, Save, Upload, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useModalA11y } from '@/components/useModalA11y';
import { useToast } from '@/components/ToastProvider';

interface ProfileHeaderProps {
  userProfile: any;
  locale: string;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  handleFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleFileDrop: (e: React.DragEvent<HTMLElement>) => void;
  isDragOver: boolean;
  setIsDragOver: (isDragOver: boolean) => void;
  avatarUrl: string | null;
  newPreview: string | null;
  uploadingAvatar: boolean;
  presetAvatars: string[];
  pendingPreset: string | null;
  pendingFile: File | null;
  handleChoosePreset: (preset: string) => void;
  isAvatarDirty: boolean;
  handleDiscardAvatar: () => void;
  handleSaveAvatar: () => void;
  t: (key: string, params?: any) => string;
}

/**
 * Top of Profile: banner, photo, name and account status. The photo opens a
 * panel to change it; the banner is the same image as the public stats card's.
 */
export function ProfileHeader(props: ProfileHeaderProps) {
  const { userProfile, locale, avatarUrl, uploadingAvatar, isAvatarDirty, t } = props;
  const { showToast } = useToast();
  const [panelOpen, setPanelOpen] = useState(false);
  const [hasBanner, setHasBanner] = useState(false);
  const [bannerVersion, setBannerVersion] = useState(() => Date.now());
  const [savingBanner, setSavingBanner] = useState(false);
  // Vertical framing of the public card, 0 = top of the picture, 100 = bottom; set in FramePanel.
  const [position, setPosition] = useState(50);
  const [framing, setFraming] = useState(false);
  const bannerInput = useRef<HTMLInputElement>(null);
  // A photo that fails to load (deleted file, expired provider link) falls back to the initial.
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);

  useEffect(() => {
    api.history
      .getCard()
      .then((c) => {
        setHasBanner(c.hasImage);
        setPosition(c.imagePosition ?? 50);
      })
      .catch(() => {});
  }, []);

  // Close the panel once a save has gone through.
  const wasUploading = useRef(false);
  useEffect(() => {
    if (wasUploading.current && !uploadingAvatar && !isAvatarDirty) setPanelOpen(false);
    wasUploading.current = uploadingAvatar;
  }, [uploadingAvatar, isAvatarDirty]);

  const onBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSavingBanner(true);
    try {
      const card = await api.history.uploadCardImage(file);
      setHasBanner(card.hasImage);
      setPosition(card.imagePosition ?? 50);
      setBannerVersion(Date.now());
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSavingBanner(false);
    }
  };

  const savePosition = async (value: number) => {
    try {
      await api.history.setCardImagePosition(value);
      setPosition(value);
      setFraming(false);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const name = userProfile?.username || '';
  const admin = userProfile?.role === 'ADMIN';
  const twoFactor = !!userProfile?.twoFactorEnabled;
  const since = userProfile?.createdAt
    ? new Date(userProfile.createdAt).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-GB', { month: 'long', year: 'numeric' })
    : null;
  const sinceShort = userProfile?.createdAt
    ? new Date(userProfile.createdAt).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-GB', { month: 'short', year: 'numeric' })
    : null;
  const chip = 'glass-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap';

  return (
    <section className="glass-card overflow-hidden relative min-h-[220px] flex flex-col justify-end">
      {/* The banner fills the whole card, dimmed so the text reads in both themes. */}
      <div className="absolute inset-0 bg-[var(--nav-active-bg)]">
        {hasBanner && (
          // eslint-disable-next-line @next/next/no-img-element -- the user's own image from our API
          <img
            src={api.history.cardImageUrl(bannerVersion)}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-40"
            style={{ objectPosition: `50% ${position}%` }}
          />
        )}
      </div>

      <div className="absolute top-3 right-3 z-10 flex gap-1.5">
        {hasBanner && (
          <button type="button" onClick={() => setFraming(true)} title={t('profile.frameTitle')} className={`${chip} hover:brightness-110 transition`}>
            <Move className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{t('profile.frameBanner')}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => bannerInput.current?.click()}
          disabled={savingBanner}
          title={t('profile.bannerHint')}
          className={`${chip} hover:brightness-110 transition`}
        >
          {savingBanner ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <ImageUp className="w-3.5 h-3.5" aria-hidden="true" />}
          <span className="sr-only sm:not-sr-only">{hasBanner ? t('profile.changeBanner') : t('profile.addBanner')}</span>
        </button>
      </div>
      {framing && (
        <FramePanel
          src={api.history.cardImageUrl(bannerVersion)}
          initial={position}
          onSave={savePosition}
          onClose={() => setFraming(false)}
          t={t}
        />
      )}
      <input ref={bannerInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onBanner} />

      <div className="relative z-10 p-4 sm:p-5 flex items-end gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            aria-label={t('profile.changePhoto')}
            className="group relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-full border-4 border-white/20 bg-[var(--bg-surface)] shadow-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]"
          >
            <span className="block w-full h-full rounded-full overflow-hidden">
              {avatarUrl && failedAvatar !== avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- avatar from our API or a provider
                <img src={avatarUrl} alt="" className="w-full h-full object-cover" onError={() => setFailedAvatar(avatarUrl)} />
              ) : (
                <span className="w-full h-full flex items-center justify-center text-3xl font-bold font-heading text-[var(--accent-text)]">
                  {(name.trim()[0] || '?').toUpperCase()}
                </span>
              )}
            </span>
            <span className="absolute -right-0.5 -bottom-0.5 w-8 h-8 rounded-full bg-[var(--accent-primary)] text-white flex items-center justify-center border-2 border-white/30 group-hover:scale-110 transition-transform">
              <Camera className="w-4 h-4" aria-hidden="true" />
            </span>
          </button>

          <div className="min-w-0">
            <h2 className="text-xl font-bold font-heading truncate leading-tight">{name}</h2>
            <p className="text-xs text-[var(--text-secondary)] truncate">{userProfile?.email}</p>
          </div>
        </div>

        {/* Stacked on the right on phones, one row on wider screens. */}
        <div className="flex flex-col items-end sm:flex-row sm:flex-wrap sm:justify-end gap-1.5 shrink-0">
          <span className={chip} title={t('settings.systemRole')}>
            <span className={`w-2 h-2 rounded-full ${admin ? 'bg-rose-400' : 'bg-emerald-400'}`} aria-hidden="true" />
            {admin ? t('profile.roleAdmin') : t('profile.roleUser')}
          </span>
          <span className={chip} title={t('settings.auth2fa')}>
            <KeyRound className={`w-3.5 h-3.5 ${twoFactor ? 'text-emerald-400' : 'text-amber-400'}`} aria-hidden="true" />
            <span className="sr-only">{t('settings.auth2fa')}:</span>
            {twoFactor ? t('settings.auth2faProtected') : t('settings.auth2faBasic')}
          </span>
          {since && (
            <span className={chip} title={t('profile.memberSince', { date: since })}>
              <CalendarDays className="w-3.5 h-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span className="sr-only">{t('profile.memberSince', { date: since })}</span>
              <span aria-hidden="true">{sinceShort}</span>
            </span>
          )}
        </div>
      </div>

      <AvatarPanel {...props} open={panelOpen} onClose={() => setPanelOpen(false)} />
    </section>
  );
}

/**
 * Frame the banner for the public card: the picture in the card's own proportions (1280×460),
 * dragged up or down (or with the arrow keys), then saved. Same on phones and desktops.
 */
function FramePanel({
  src,
  initial,
  onSave,
  onClose,
  t,
}: {
  src: string;
  initial: number;
  onSave: (position: number) => Promise<void>;
  onClose: () => void;
  t: (key: string, params?: any) => string;
}) {
  const { dialogProps } = useModalA11y(true, onClose, 'frame-panel-title');
  const [position, setPosition] = useState(initial);
  const [saving, setSaving] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ y: number; start: number; overflow: number } | null>(null);

  /** Pixels of the picture hidden above and below (object-fit: cover); 0 = nothing to frame. */
  const hiddenHeight = () => {
    const el = img.current;
    if (!el?.naturalWidth || !el.naturalHeight) return 0;
    const scale = Math.max(el.clientWidth / el.naturalWidth, el.clientHeight / el.naturalHeight);
    return el.naturalHeight * scale - el.clientHeight;
  };
  const clamp = (n: number) => Math.min(100, Math.max(0, n));

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const overflow = hiddenHeight();
    if (overflow < 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, start: position, overflow };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    // Dragging down brings the top of the picture into view.
    if (d) setPosition(clamp(d.start - ((e.clientY - d.y) / d.overflow) * 100));
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    setPosition((p) => clamp(Math.round(p) + (e.key === 'ArrowUp' ? -5 : 5)));
  };
  const save = async () => {
    setSaving(true);
    await onSave(Math.round(position));
    setSaving(false);
  };

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        {...dialogProps}
        className="w-full max-w-[640px] rounded-[var(--radius-lg,10px)] border border-[var(--glass-border)] bg-[var(--bg-app)] shadow-[var(--glass-shadow-lg)] text-[var(--text-primary)] p-5 sm:p-6 space-y-4 outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="frame-panel-title" className="text-base font-bold font-heading">
            {t('profile.frameTitle')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-1.5 rounded-[6px] hover:bg-[var(--bg-surface-hover)]">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div
          className="relative w-full aspect-[1280/460] rounded-[8px] overflow-hidden bg-[var(--bg-surface)] cursor-grab active:cursor-grabbing select-none touch-none focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="slider"
          aria-label={t('profile.frameTitle')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(position)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- the user's own image from our API */}
          <img ref={img} src={src} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover pointer-events-none" style={{ objectPosition: `50% ${position}%` }} />
        </div>
        <p className="text-xs text-[var(--text-secondary)]">{t('profile.dragToFrame')}</p>
        <div className="flex items-center justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Choose a new photo: upload one (or drop it on the preview) or pick a stock avatar, then save. */
function AvatarPanel({
  open,
  onClose,
  fileInputRef,
  handleFileInputChange,
  handleFileDrop,
  isDragOver,
  setIsDragOver,
  avatarUrl,
  newPreview,
  uploadingAvatar,
  presetAvatars,
  pendingPreset,
  pendingFile,
  handleChoosePreset,
  isAvatarDirty,
  handleDiscardAvatar,
  handleSaveAvatar,
  t,
}: ProfileHeaderProps & { open: boolean; onClose: () => void }) {
  const close = () => {
    if (isAvatarDirty) handleDiscardAvatar();
    onClose();
  };
  const { dialogProps } = useModalA11y(open, close, 'avatar-panel-title');
  const [failed, setFailed] = useState<string | null>(null);
  const shown = newPreview ?? avatarUrl;

  return (
    <>
      {/* Outside the portal so the input exists even while the panel is closed. */}
      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/jpg" className="hidden" onChange={handleFileInputChange} />
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <div
              {...dialogProps}
              className="w-full max-w-[480px] rounded-[var(--radius-lg,10px)] border border-[var(--glass-border)] bg-[var(--bg-app)] shadow-[var(--glass-shadow-lg)] text-[var(--text-primary)] p-6 space-y-5 outline-none"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 id="avatar-panel-title" className="text-base font-bold font-heading">
                  {t('profile.photoTitle')}
                </h2>
                <button type="button" onClick={close} aria-label={t('common.close')} className="p-1.5 rounded-[6px] hover:bg-[var(--bg-surface-hover)]">
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(e.dataTransfer.types.includes('Files'));
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleFileDrop}
                  aria-label={t('profile.uploadPhoto')}
                  className={`relative w-28 h-28 shrink-0 rounded-full overflow-hidden border-2 border-dashed bg-[var(--bg-surface)] flex items-center justify-center cursor-pointer transition-colors ${
                    isDragOver || newPreview ? 'border-[var(--accent-primary)]' : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {shown && failed !== shown ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local preview or our API
                    <img src={shown} alt="" className="w-full h-full object-cover" onError={() => setFailed(shown)} />
                  ) : (
                    <Camera className="w-7 h-7 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                  {uploadingAvatar && (
                    <span className="absolute inset-0 bg-black/70 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-white animate-spin" aria-hidden="true" />
                    </span>
                  )}
                </button>
                <div className="space-y-2 min-w-0">
                  <button type="button" className="btn-secondary" onClick={() => fileInputRef.current?.click()}>
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('profile.uploadPhoto')}
                  </button>
                  <p className="text-[11px] text-[var(--text-muted)]">{t('profile.photoHint')}</p>
                </div>
              </div>

              {presetAvatars.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">{t('settings.presetAvatars')}</span>
                  <div className="flex flex-wrap gap-2">
                    {presetAvatars.map((preset) => {
                      const selected = pendingPreset ? pendingPreset === preset : !pendingFile && avatarUrl === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleChoosePreset(preset)}
                          disabled={uploadingAvatar}
                          aria-pressed={selected}
                          className={`w-11 h-11 rounded-full overflow-hidden border-2 transition-all cursor-pointer disabled:opacity-40 ${
                            selected ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30' : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- stock avatars from our API */}
                          <img src={preset} alt="" width={44} height={44} className="w-full h-full object-cover" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button type="button" className="btn-secondary" onClick={close}>
                  {t('common.cancel')}
                </button>
                <button type="button" className="btn-primary" onClick={handleSaveAvatar} disabled={uploadingAvatar || !isAvatarDirty}>
                  {uploadingAvatar ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
                  {t('settings.saveAvatarChanges')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
