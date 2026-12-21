import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Tone = 'success' | 'error';
type Item = { id: number; tone: Tone; text: string };

const ToastContext = createContext<(text: string, tone?: Tone) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const push = useCallback((text: string, tone: Tone = 'success') => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, tone, text }]);
    if (tone !== 'error') {
      window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 4000);
    }
  }, []);
  const close = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed right-3 top-3 z-50 flex w-[min(100%-1.5rem,20rem)] flex-col gap-2 md:right-4 md:top-4 max-md:top-auto max-md:bottom-20"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-2 rounded-2xl border px-3 py-2 text-sm shadow-sm ${item.tone === 'error' ? 'border-chilli bg-chilli-light text-ink' : 'border-leaf bg-white text-ink'}`}
          >
            <p className="min-w-0 flex-1">{item.text}</p>
            {item.tone === 'error' ? (
              <button
                type="button"
                className="shrink-0 cursor-pointer text-ink-60 hover:text-ink"
                aria-label="Close"
                onClick={() => close(item.id)}
              >
                ×
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useAdminToast() {
  return useContext(ToastContext);
}
