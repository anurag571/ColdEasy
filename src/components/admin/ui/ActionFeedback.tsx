import { useEffect, useRef, useState } from 'react';
import { useAdminToast } from './Toast';

export function ActionNote({
  text,
  tone,
}: {
  text: string;
  tone: 'success' | 'error';
}) {
  if (!text) return null;
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className={`text-sm ${tone === 'error' ? 'text-chilli' : 'text-leaf'}`}
    >
      {text}
    </p>
  );
}

/** Success stays 3 seconds. Errors stay until the next action. Both also go to the toast. */
export function useActionNote() {
  const toast = useAdminToast();
  const [text, setText] = useState('');
  const [tone, setTone] = useState<'success' | 'error'>('success');
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );

  function clearTimer() {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  }

  function succeed(message: string) {
    clearTimer();
    setTone('success');
    setText(message);
    toast(message, 'success');
    timer.current = window.setTimeout(() => {
      setText('');
      timer.current = null;
    }, 3000);
  }

  function fail(message: string) {
    clearTimer();
    setTone('error');
    setText(message);
    toast(message, 'error');
  }

  function clear() {
    clearTimer();
    setText('');
  }

  return { text, tone, succeed, fail, clear };
}

/** One in-flight write at a time, so a double click cannot fire twice. */
export function useBusyLock() {
  const lock = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(id: string, work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(id);
    try {
      await work();
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  return { busy, run };
}
