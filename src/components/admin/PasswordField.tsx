import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const field =
  'w-full rounded-xl border border-ink/15 bg-cream px-4 py-3 text-sm text-ink font-body focus:outline-none focus:ring-2 focus:ring-leaf';

export function UsernameField({ email }: { email: string }) {
  return (
    <input
      type="email"
      name="username"
      autoComplete="username"
      value={email}
      readOnly
      tabIndex={-1}
      className="sr-only"
    />
  );
}

export function PasswordField({
  value,
  onChange,
  autoComplete,
  placeholder,
  name,
}: {
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  placeholder: string;
  name: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input
        className={`${field} pr-12`}
        type={shown ? 'text' : 'password'}
        name={name}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-60"
        aria-label={shown ? 'Hide password' : 'Show password'}
        onClick={() => setShown((current) => !current)}
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
