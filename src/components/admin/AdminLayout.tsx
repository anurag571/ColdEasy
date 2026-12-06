import { useEffect, useState, type ReactNode } from 'react';
import { suppressAdminReturn } from '../../lib/adminReturn';
import { supabase } from '../../lib/supabase';
import { useAdminSession } from '../../lib/useAdminSession';
import { isNavActive, navForRole, type NavItem } from './adminNav';

export async function signOutStaff(): Promise<void> {
  suppressAdminReturn();
  try {
    await supabase?.auth.signOut({ scope: 'local' });
  } catch {
    // A network failure must still leave this browser signed out.
  } finally {
    suppressAdminReturn();
    window.location.replace('/#/admin');
    window.location.reload();
  }
}

function NavLinks({ items, hash, onNavigate }: { items: NavItem[]; hash: string; onNavigate?: () => void }) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon;
        const childActive = item.children?.some((child) => isNavActive(child.hash, hash));
        const active = isNavActive(item.hash, hash) || Boolean(childActive);
        const href = item.children?.[0]?.hash ?? item.hash;
        return (
          <li key={item.label}>
            <a
              href={href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${active ? 'bg-leaf/15 font-semibold text-leaf' : 'text-ink'}`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {item.label}
            </a>
            {item.children && item.children.length > 0 && (
              <ul className="ml-6 mt-1 space-y-1">
                {item.children.map((child) => {
                  const ChildIcon = child.icon;
                  const childOn = isNavActive(child.hash, hash);
                  return (
                    <li key={child.hash}>
                      <a
                        href={child.hash}
                        onClick={onNavigate}
                        aria-current={childOn ? 'page' : undefined}
                        className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm ${childOn ? 'font-semibold text-leaf' : 'text-ink-60'}`}
                      >
                        <ChildIcon className="h-4 w-4" aria-hidden />
                        {child.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const session = useAdminSession();
  const role = session.status === 'ready' ? session.role : '';
  const items = navForRole(role);
  const primary = items.slice(0, 4);
  const overflow = items.slice(4);
  const [hash, setHash] = useState(() => window.location.hash || '#/admin');
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  function beginSignOut() {
    setMenuOpen(false);
    setMoreOpen(false);
    setSigningOut(true);
    void signOutStaff();
  }

  useEffect(() => {
    const sync = () => setHash(window.location.hash || '#/admin');
    window.addEventListener('hashchange', sync);
    window.addEventListener('ce:navigate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('ce:navigate', sync);
    };
  }, []);

  useEffect(() => {
    const existing = document.querySelector('meta[name="robots"]');
    const meta = existing ?? document.createElement('meta');
    const previous = existing?.getAttribute('content') ?? null;
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow');
    if (!existing) document.head.appendChild(meta);
    return () => {
      if (previous) meta.setAttribute('content', previous);
      else meta.remove();
    };
  }, []);

  useEffect(() => {
    if (!supabase || session.status !== 'ready') return;
    let cancelled = false;
    supabase.auth.getUser().then(async ({ data }) => {
      const id = data.user?.id;
      if (!id) return;
      const { data: row } = await supabase.from('admin_users').select('full_name').eq('id', id).maybeSingle();
      if (!cancelled) setName(row?.full_name ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [session.status]);

  if (session.status === 'signed_out') {
    return (
      <main className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-sm text-ink">Sign in on the staff page to continue.</p>
        <a href="/#/admin" className="mt-4 inline-block text-sm font-semibold text-leaf underline">
          Go to staff sign-in
        </a>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-sand text-ink md:grid md:grid-cols-[14rem_1fr]">
      <aside className="hidden border-r border-ink/10 bg-cream px-3 py-6 md:block">
        <p className="px-3 font-heading text-xs font-bold uppercase tracking-wider text-ink">ColdEasy</p>
        <nav className="mt-4" aria-label="Staff">
          <NavLinks items={items} hash={hash} />
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-end border-b border-ink/10 bg-cream px-4 py-3">
          <div className="relative">
            <button
              type="button"
              className="rounded-full border border-ink/15 px-3 py-2 text-left text-xs disabled:opacity-60"
              aria-expanded={menuOpen}
              disabled={signingOut}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="block font-semibold text-ink">{signingOut ? 'Signing out...' : name ?? 'Staff'}</span>
              <span className="block text-ink-60">{signingOut ? 'Please wait' : role || 'Account'}</span>
            </button>
            {(menuOpen || signingOut) && (
              <div className="absolute right-0 z-20 mt-2 w-44 rounded-2xl border border-ink/10 bg-cream p-2 shadow-lg">
                {!signingOut && (
                  <a href="/#/admin/account" className="block rounded-xl px-3 py-2 text-sm" onClick={() => setMenuOpen(false)}>
                    Account
                  </a>
                )}
                <button type="button" className="block w-full rounded-xl px-3 py-2 text-left text-sm disabled:opacity-60" onClick={beginSignOut} disabled={signingOut}>
                  {signingOut ? 'Signing out...' : 'Sign out'}
                </button>
              </div>
            )}
          </div>
        </header>
        {children}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-cream md:hidden" aria-label="Staff">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${primary.length + (overflow.length > 0 ? 1 : 0)}, minmax(0, 1fr))` }}>
          {primary.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.hash, hash) || Boolean(item.children?.some((child) => isNavActive(child.hash, hash)));
            const href = item.children ? undefined : item.hash;
            return (
              <li key={item.label}>
                {item.children ? (
                  <button
                    type="button"
                    className={`flex w-full flex-col items-center gap-1 px-1 py-2 text-[10px] ${active ? 'font-semibold text-leaf' : 'text-ink'}`}
                    onClick={() => setMoreOpen((open) => !open)}
                  >
                    <Icon className="h-5 w-5" aria-hidden />
                    {item.label}
                  </button>
                ) : (
                  <a
                    href={href}
                    className={`flex flex-col items-center gap-1 px-1 py-2 text-[10px] ${active ? 'font-semibold text-leaf' : 'text-ink'}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden />
                    {item.label}
                  </a>
                )}
              </li>
            );
          })}
          {overflow.length > 0 && (
            <li>
              <button type="button" className="flex w-full flex-col items-center gap-1 px-1 py-2 text-[10px]" onClick={() => setMoreOpen((open) => !open)}>
                More
              </button>
            </li>
          )}
        </ul>
        {moreOpen && (
          <div className="border-t border-ink/10 p-3">
            <NavLinks
              items={overflow.length > 0 ? overflow : items.filter((item) => item.children)}
              hash={hash}
              onNavigate={() => setMoreOpen(false)}
            />
          </div>
        )}
      </nav>
    </div>
  );
}
