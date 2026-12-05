import React, { useRef, useState } from 'react';
import { findOrder } from '../lib/checkoutClient';
import { navigate } from '../lib/router';
import { useLanguage } from '../context/LanguageContext';
import { TurnstileWidget, turnstileRequired, type TurnstileHandle } from '../components/TurnstileWidget';

export const TrackOrderPage: React.FC = () => {
  const { t } = useLanguage();
  const [orderNo, setOrderNo] = useState('');
  const [mobile, setMobile] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const turnstileRef = useRef<TurnstileHandle>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (turnstileRequired && !token) {
      setError('checkout.err.turnstile');
      return;
    }
    const result = await findOrder(orderNo.trim(), mobile.trim(), token || undefined);
    if (result.token) {
      navigate(`/order/${result.token}`);
      return;
    }
    setError(result.error === 'rate_limited' ? 'track.limited' : 'track.missing');
    turnstileRef.current?.reset();
  };

  return (
    <div className="w-full bg-cream py-12">
      <form onSubmit={(event) => void onSubmit(event)} className="mx-auto max-w-md space-y-4 px-4">
        <h1 className="font-heading text-2xl font-bold uppercase text-ink">{t('track.title')}</h1>
        <label className="block text-xs font-bold uppercase text-ink">
          {t('track.order_no')}
          <input value={orderNo} onChange={(event) => setOrderNo(event.target.value)} className="mt-1 w-full min-h-[44px] rounded-full border border-ink/20 px-4 text-sm font-medium" />
        </label>
        <label className="block text-xs font-bold uppercase text-ink">
          {t('track.mobile')}
          <input value={mobile} onChange={(event) => setMobile(event.target.value)} inputMode="tel" className="mt-1 w-full min-h-[44px] rounded-full border border-ink/20 px-4 text-sm font-medium" />
        </label>
        <TurnstileWidget ref={turnstileRef} onToken={setToken} />
        {error ? <p className="text-sm text-chilli">{t(error)}</p> : null}
        <button type="submit" className="min-h-[44px] w-full rounded-full bg-leaf font-heading text-sm font-bold uppercase text-white">
          {t('track.submit')}
        </button>
      </form>
    </div>
  );
};
