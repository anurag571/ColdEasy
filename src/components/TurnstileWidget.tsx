import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useTheme } from '../context/ThemeContext';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};

let loader: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (!loader) {
    loader = new Promise((resolve, reject) => {
      const ready = () => {
        const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
        if (api) resolve(api);
        else reject(new Error('Turnstile did not load'));
      };
      if ((window as unknown as { turnstile?: TurnstileApi }).turnstile) {
        ready();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = ready;
      script.onerror = () => reject(new Error('Turnstile failed to load'));
      document.head.appendChild(script);
    });
  }
  return loader;
}

export type TurnstileHandle = { reset: () => void };

export const turnstileRequired = Boolean(SITE_KEY);

export const TurnstileWidget = forwardRef<TurnstileHandle, { onToken: (token: string) => void }>(
  function TurnstileWidget({ onToken }, ref) {
    const { theme } = useTheme();
    const elRef = useRef<HTMLDivElement>(null);
    const widgetId = useRef<string | null>(null);
    const onTokenRef = useRef(onToken);
    onTokenRef.current = onToken;

    useImperativeHandle(ref, () => ({
      reset() {
        const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
        if (api && widgetId.current) api.reset(widgetId.current);
        onTokenRef.current('');
      },
    }));

    useEffect(() => {
      if (!SITE_KEY) {
        onTokenRef.current('');
        return;
      }
      const el = elRef.current;
      if (!el) return;
      let cancelled = false;
      loadTurnstile()
        .then((api) => {
          if (cancelled || !elRef.current) return;
          widgetId.current = api.render(elRef.current, {
            sitekey: SITE_KEY,
            callback: (token: string) => onTokenRef.current(token),
            'expired-callback': () => onTokenRef.current(''),
            'error-callback': () => onTokenRef.current(''),
            appearance: 'interaction-only',
            theme,
          });
        })
        .catch(() => onTokenRef.current(''));
      return () => {
        cancelled = true;
        const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
        if (api && widgetId.current) api.remove(widgetId.current);
        widgetId.current = null;
      };
    }, [theme]);

    if (!SITE_KEY) return null;
    return <div ref={elRef} className="min-h-8" />;
  },
);
