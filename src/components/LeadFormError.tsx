import { waLink } from '../lib/wa';
import type { LeadReason } from '../lib/submitLead';
import { useLanguage } from '../context/LanguageContext';

export function LeadFormError({ reason }: { reason: LeadReason }) {
  const { t } = useLanguage();
  const message =
    reason === 'rate_limited'
      ? t('form.error.rate_limited')
      : reason === 'verification_failed'
        ? t('form.error.verification_failed')
        : reason === 'not_configured'
          ? t('form.error.not_configured')
          : reason === 'server'
            ? t('form.error.server')
            : t('form.error.network');
  const showWhatsApp = reason !== 'verification_failed';
  return (
    <p className="text-xs text-chilli font-medium">
      {message}{' '}
      {showWhatsApp && (
        <a href={waLink({ type: 'general' })} className="underline" target="_blank" rel="noreferrer">
          WhatsApp
        </a>
      )}
    </p>
  );
}
