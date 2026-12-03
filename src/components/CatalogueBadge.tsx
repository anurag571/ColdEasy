import { supabaseConfigError } from '../lib/supabase';
import { useCatalogue } from '../data/useCatalogue';

const PRODUCTION_HOSTS = new Set(['coldeasy.in', 'www.coldeasy.in']);

/** Staging and local only. Shows whether the page is reading Supabase or the built-in catalogue. */
export function CatalogueBadge() {
  const { source } = useCatalogue();
  if (typeof window === 'undefined' || PRODUCTION_HOSTS.has(window.location.hostname)) return null;

  const live = source === 'supabase';
  return (
    <div
      className={`group fixed bottom-4 left-4 z-40 rounded-full px-3 py-1.5 font-heading text-[11px] font-bold uppercase tracking-wide shadow-md ${
        live ? 'bg-leaf text-white' : 'bg-marigold text-[#251A10]'
      }`}
      title={supabaseConfigError ?? undefined}
    >
      {live ? 'Catalogue: Supabase' : 'Catalogue: mock'}
      {supabaseConfigError && (
        <span className="pointer-events-none absolute bottom-full left-0 mb-2 hidden w-64 rounded-xl bg-ink p-3 text-left font-body text-[11px] font-normal normal-case tracking-normal text-cream group-hover:block">
          {supabaseConfigError}
        </span>
      )}
    </div>
  );
}
