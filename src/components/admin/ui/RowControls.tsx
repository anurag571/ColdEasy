import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { useRef } from 'react';

const buttonClass =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/20 bg-white text-ink transition hover:bg-sand hover:brightness-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf disabled:cursor-not-allowed disabled:opacity-40';

export function RowControls({
  index,
  count,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);

  function move(direction: -1 | 1) {
    onMove(direction);
    window.requestAnimationFrame(() => {
      const dest = index + direction;
      const group = document.querySelector(`[data-row-controls="${dest}"]`);
      const label = direction < 0 ? 'Move up' : 'Move down';
      const button = group?.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
      (button ?? (direction < 0 ? upRef : downRef).current)?.focus();
    });
  }

  return (
    <span className="inline-flex items-center gap-1" data-row-controls={index}>
      <button
        ref={upRef}
        type="button"
        className={buttonClass}
        aria-label="Move up"
        title="Move up"
        disabled={index === 0}
        onClick={() => move(-1)}
      >
        <ChevronUp className="h-4 w-4" aria-hidden />
      </button>
      <button
        ref={downRef}
        type="button"
        className={buttonClass}
        aria-label="Move down"
        title="Move down"
        disabled={index >= count - 1}
        onClick={() => move(1)}
      >
        <ChevronDown className="h-4 w-4" aria-hidden />
      </button>
      <button
        type="button"
        className={`${buttonClass} hover:border-chilli hover:bg-chilli-light hover:text-chilli`}
        aria-label="Remove row"
        title="Remove row"
        onClick={onRemove}
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </span>
  );
}
