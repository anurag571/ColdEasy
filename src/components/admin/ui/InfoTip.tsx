import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { helpFor } from '../../../content/adminHelp';

type Mode = 'closed' | 'soft' | 'pinned';

type Box = { top: number; left: number; width: number; maxHeight: number };

function placeTip(anchor: DOMRect, height: number): Box {
  const margin = 8;
  const narrow = window.innerWidth < 768;
  const bottomReserve = narrow ? 152 : 84;
  const side = narrow ? 12 : 8;
  const width = Math.min(256, window.innerWidth - side * 2);
  let left = anchor.left;
  if (left + width > window.innerWidth - side) left = window.innerWidth - side - width;
  if (left < side) left = side;
  const maxBottom = window.innerHeight - bottomReserve;
  let top = anchor.bottom + margin;
  let maxHeight = Math.min(Math.max(height, 48), 180);
  if (top + maxHeight > maxBottom) {
    const above = anchor.top - margin - maxHeight;
    if (above >= margin) top = above;
    else {
      top = margin;
      maxHeight = Math.max(72, maxBottom - margin);
    }
  }
  return { top, left, width, maxHeight };
}

export function InfoTip({
  helpKey,
  role = '',
  label,
  text,
}: {
  helpKey?: string;
  role?: string;
  label?: string;
  text?: string;
}) {
  const copy = helpKey ? helpFor(helpKey, role) : undefined;
  const fieldLabel = label ?? copy?.label ?? 'this field';
  const body = text ?? copy?.info ?? '';
  const popId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<Mode>('closed');
  const [mode, setMode] = useState<Mode>('closed');
  const [box, setBox] = useState<Box | null>(null);
  const [root, setRoot] = useState<Element | null>(null);
  const closeTimer = useRef<number | null>(null);

  function setModeBoth(next: Mode) {
    modeRef.current = next;
    setMode(next);
  }

  function clearTimer() {
    if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }

  const open = mode !== 'closed' && body !== '';

  useEffect(() => () => clearTimer(), []);

  useLayoutEffect(() => {
    if (!open) {
      setRoot(null);
      setBox(null);
      return;
    }
    setRoot(buttonRef.current?.closest('.admin-shell') ?? document.body);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !root) return;
    function place() {
      const anchor = buttonRef.current?.getBoundingClientRect();
      const pop = popRef.current;
      if (!anchor || !pop) return;
      setBox(placeTip(anchor, pop.scrollHeight));
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, root, body]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setModeBoth('closed');
      buttonRef.current?.blur();
    }
    function onPointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setModeBoth('closed');
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  if (!body) return null;

  function holdOpen() {
    clearTimer();
    if (modeRef.current === 'closed') setModeBoth('soft');
  }

  function release() {
    clearTimer();
    if (modeRef.current !== 'soft') return;
    closeTimer.current = window.setTimeout(() => {
      if (modeRef.current === 'soft' && document.activeElement !== buttonRef.current)
        setModeBoth('closed');
    }, 200);
  }

  const popStyle: CSSProperties | undefined = box
    ? {
        position: 'fixed',
        top: box.top,
        left: box.left,
        width: box.width,
        maxHeight: box.maxHeight,
      }
    : { position: 'fixed', top: 0, left: 0, width: 256, visibility: 'hidden' };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-60 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
        aria-label={`About ${fieldLabel}`}
        aria-expanded={open}
        aria-controls={popId}
        aria-describedby={open ? popId : undefined}
        onMouseEnter={holdOpen}
        onMouseLeave={release}
        onFocus={() => {
          if (modeRef.current !== 'pinned') setModeBoth('soft');
        }}
        onBlur={(event) => {
          if (popRef.current?.contains(event.relatedTarget as Node)) return;
          if (modeRef.current === 'soft') setModeBoth('closed');
        }}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setModeBoth(modeRef.current === 'pinned' ? 'closed' : 'pinned');
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          setModeBoth('closed');
        }}
      >
        <span
          aria-hidden
          className="grid h-5 w-5 place-items-center rounded-full border border-current text-[11px] font-semibold leading-none"
        >
          i
        </span>
      </button>
      {open && root
        ? createPortal(
            <div
              ref={popRef}
              id={popId}
              role="tooltip"
              style={popStyle}
              className="z-40 overflow-y-auto rounded-xl border border-ink/15 bg-white p-3 text-xs leading-5 text-ink shadow-sm"
              onMouseEnter={holdOpen}
              onMouseLeave={release}
            >
              {body}
            </div>,
            root,
          )
        : null}
    </>
  );
}
