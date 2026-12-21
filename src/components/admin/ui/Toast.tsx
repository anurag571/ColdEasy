import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Tone = 'success' | 'error';
type Item = {
  id: number;
  tone: Tone;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
};

type ToastFn = {
  (text: string, tone?: Tone): void;
  undo: (text: string, onUndo: () => void) => void;
};

const ToastContext = createContext<ToastFn>(Object.assign(() => undefined, { undo: () => undefined }));

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const close = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);
  const push = useCallback((text: string, tone: Tone = 'success') => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, tone, text }]);
    if (tone !== 'error') {
      window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 4000);
    }
  }, []);
  const undo = useCallback((text: string, onUndo: () => void) => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, tone: 'success', text, actionLabel: 'Undo', onAction: onUndo }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 6000);
  }, []);
  const value = Object.assign(push, { undo }) as ToastFn;

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="no-print pointer-events-none fixed right-3 top-3 z-50 flex w-[min(100%-1.5rem,20rem)] flex-col gap-2 md:right-4 md:top-4 max-md:top-auto max-md:bottom-20"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start gap-2 rounded-2xl border px-3 py-2 text-sm shadow-sm ${item.tone === 'error' ? 'border-chilli bg-chilli-light text-ink' : 'border-leaf bg-white text-ink'}`}
          >
            <p className="min-w-0 flex-1">{item.text}</p>
            {item.actionLabel && item.onAction ? (
              <button
                type="button"
                className="shrink-0 cursor-pointer font-semibold text-leaf"
                onClick={() => {
                  item.onAction?.();
                  close(item.id);
                }}
              >
                {item.actionLabel}
              </button>
            ) : null}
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
