import { useEffect, useRef } from 'react';

export function FormHoneypot({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const onChangeRef = useRef(onChange);
  const typed = useRef(false);
  onChangeRef.current = onChange;
  useEffect(() => {
    // Browsers autofill name="website". Clear that so a real person is not discarded.
    const early = window.setTimeout(() => onChangeRef.current(''), 300);
    const late = window.setTimeout(() => onChangeRef.current(''), 2000);
    return () => {
      window.clearTimeout(early);
      window.clearTimeout(late);
    };
  }, []);
  return (
    <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
      <input
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={value}
        onKeyDown={() => {
          typed.current = true;
        }}
        onChange={(event) => {
          if (typed.current) onChange(event.target.value);
        }}
      />
    </div>
  );
}
