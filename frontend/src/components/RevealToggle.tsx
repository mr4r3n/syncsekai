'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';

/** Eye button that shows or hides a masked token (see lib/maskSecret). */
export function RevealToggle({ revealed, onToggle }: { revealed: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const label = revealed ? t('common.hideSecret') : t('common.showSecret');
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={revealed}
      aria-label={label}
      title={label}
      className="btn-secondary btn-icon"
    >
      {revealed ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
    </button>
  );
}
