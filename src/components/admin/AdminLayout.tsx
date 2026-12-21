import { useEffect, useState, type ReactNode } from 'react';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Logo } from '../Logo';
import { suppressAdminReturn } from '../../lib/adminReturn';
import { supabase } from '../../lib/supabase';
import { useAdminSession } from '../../lib/useAdminSession';
import { isNavActive, navForRole, type NavItem } from './adminNav';
import { useAdminTheme } from './ui/adminTheme';

const SIDEBAR_KEY = 'ce_admin_sidebar';

const GROUPS: { label: string; names: string[] }[] = [
  { label: 'Sell', names: ['Home', 'Leads', 'Quotes', 'Orders', 'Customers', 'Dealers'] },
  { label: 'Catalogue', names: ['Products', 'Inventory'] },
  { label: 'Control', names: ['Team', 'Audit', 'Privacy', 'Settings'] },
];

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

function stagingHost(): boolean {
  const host = window.location.hostname;
  return host === 'cold-easy.vercel.app' || host === 'localhost' || host === '127.0.0.1';
}

function crumbs(hash: string, productName?: string | null): { label: string; href?: string }[] {
  const path = hash.split('?')[0].replace(/^#\/?/, '');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'admin') return [{ label: 'Home', href: '/#/admin' }];
  const trail: { label: string; href?: string }[] = [{ label: 'Home', href: '/#/admin' }];
  if (parts[1]) trail.push({ label: parts[1][0].toUpperCase() + parts[1].slice(1), href: `/#/admin/${parts[1]}` });
  if (parts[2]) {
    const raw = decodeURIComponent(parts[2]);
    const settingsLabel = raw === 'shop' ? 'Shop settings' : raw === 'alerts' ? 'Alerts' : raw === 'dealer-tiers' ? 'Dealer tiers' : raw;
    const label = parts[1] === 'products' && productName ? productName : parts[1] === 'settings' ? settingsLabel : raw;
    trail.push({ label });
  }
  return trail;
}

function NavLinks({
  items,
  hash,
  collapsed,
  onNavigate,
}: {
  items: NavItem[];
  hash: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const grouped = GROUPS.map((group) => ({
    ...group,
    items: group.names.map((name) => items.find((item) => item.label === name)).filter((item): item is NavItem => Boolean(item)),
  })).filter((group) => group.items.length > 0);
  const named = new Set(GROUPS.flatMap((group) => group.names));
  const rest = items.filter((item) => !named.has(item.label));
  if (rest.length > 0) grouped.push({ label: 'More', names: [], items: rest });

  return (
    <div className="space-y-4">
      {grouped.map((group) => (
        <div key={group.label}>
          {collapsed ? null : <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-[#A39E98]">{group.label}</p>}
          <ul className="mt-1 space-y-1">
            {group.items.map((item) => {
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
                    aria-label={collapsed ? item.label : undefined}
                    title={collapsed ? item.label : undefined}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FCFBF1] ${active ? 'border-l-2 border-leaf bg-white/10 font-semibold text-white' : 'text-[#F7F5EE]'}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    {collapsed ? null : item.label}
                  </a>
                  {!collapsed && item.children && item.children.length > 0 ? (
                    <ul className="ml-6 mt-1 space-y-1">
                      {item.children.map((child) => {
                        const childOn = isNavActive(child.hash, hash);
                        return (
                          <li key={child.hash}>
                            <a
                              href={child.hash}
                              onClick={onNavigate}
                              aria-current={childOn ? 'page' : undefined}
                              className={`block rounded-xl px-3 py-1.5 text-sm ${childOn ? 'font-semibold text-white' : 'text-[#A39E98]'}`}
                            >
                              {child.label}
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const session = useAdminSession();
  const { theme, setTheme } = useAdminTheme();
  const role = session.status === 'ready' ? session.role : '';
  const items = navForRole(role);
  const primary = items.slice(0, 4);
  const overflow = items.slice(4);
  const [hash, setHash] = useState(() => window.location.hash || '#/admin');
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [productName, setProductName] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === '1';
    } catch {
      return false;
    }
  });

  function beginSignOut() {
    setMenuOpen(false);
    setMoreOpen(false);
    setSigningOut(true);
    void signOutStaff();
  }

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
    } catch {
      // Private mode can refuse localStorage.
    }
  }, [collapsed]);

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
    const parts = (hash.split('?')[0].replace(/^#\/?/, '').split('/').filter(Boolean));
    if (!supabase || parts[1] !== 'products' || !parts[2]) {
      setProductName(null);
      return;
    }
    let cancelled = false;
    const slug = decodeURIComponent(parts[2]);
    supabase.from('products').select('name').eq('slug', slug).maybeSingle().then(({ data }) => {
      if (!cancelled) setProductName(data?.name ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [hash]);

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
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center px-4 py-16 text-center">
        <Logo variant="horizontal-color" height={36} lockVariant />
        <p className="mt-6 text-sm text-ink">Sign in on the staff page to continue.</p>
        <a href="/#/admin" className="mt-4 inline-block text-sm font-semibold text-leaf underline">
          Go to staff sign-in
        </a>
      </main>
    );
  }

  const trail = crumbs(hash, productName);

  return (
    <div className={`admin-shell min-h-screen md:grid ${collapsed ? 'md:grid-cols-[4.5rem_1fr]' : 'md:grid-cols-[15rem_1fr]'}`}>
      <aside className="no-print hidden bg-[#251A10] px-2 py-4 text-[#FCFBF1] md:block">
        <div className={`flex items-center gap-2 px-2 ${collapsed ? 'justify-center' : ''}`}>
          {collapsed ? null : (
            <>
              <Logo variant="horizontal-reversed" height={36} lockVariant />
              <span className="text-xs text-[#A39E98]">Admin</span>
            </>
          )}
        </div>
        <button
          type="button"
          className="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl text-[#FCFBF1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FCFBF1]"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
        </button>
        <nav className="mt-2" aria-label="Staff">
          <NavLinks items={items} hash={hash} collapsed={collapsed} />
        </nav>
      </aside>
      <div className="min-w-0">
        {stagingHost() ? (
          <p className="no-print bg-marigold px-3 py-1 text-center text-xs font-semibold text-ink">STAGING: test data</p>
        ) : null}
        <header className="no-print flex items-center justify-between gap-3 border-b border-ink/10 bg-white px-4 py-3">
          <nav aria-label="Breadcrumb" className="min-w-0 truncate text-xs text-ink-60">
            {trail.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`}>
                {index > 0 ? ' / ' : ''}
                {crumb.href && index < trail.length - 1 ? <a className="underline" href={crumb.href}>{crumb.label}</a> : crumb.label}
              </span>
            ))}
          </nav>
          <div className="relative">
            <button
              type="button"
              className="min-h-11 rounded-full border border-ink/15 px-3 py-2 text-left text-xs disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-leaf"
              aria-expanded={menuOpen}
              aria-label="User menu"
              disabled={signingOut}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="block font-semibold text-ink">{signingOut ? 'Signing out...' : name ?? 'Staff'}</span>
              <span className="block text-ink-60">{signingOut ? 'Please wait' : role || 'Account'}</span>
            </button>
            {(menuOpen || signingOut) && (
              <div className="absolute right-0 z-20 mt-2 w-52 rounded-2xl border border-ink/10 bg-white p-2 shadow-sm">
                <p className="px-3 py-1 text-sm font-semibold text-ink">{name ?? 'Staff'}</p>
                <p className="px-3 pb-2 text-xs text-ink-60">{role || 'Account'}</p>
                <button
                  type="button"
                  className="block min-h-11 w-full rounded-xl px-3 py-2 text-left text-sm"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                >
                  {theme === 'dark' ? 'Light workspace' : 'Dark workspace'}
                </button>
                {!signingOut && (
                  <a href="/#/admin/account" className="block min-h-11 rounded-xl px-3 py-2 text-sm" onClick={() => setMenuOpen(false)}>
                    Account
                  </a>
                )}
                <button type="button" className="block min-h-11 w-full rounded-xl px-3 py-2 text-left text-sm disabled:opacity-60" onClick={beginSignOut} disabled={signingOut}>
                  {signingOut ? 'Signing out...' : 'Sign out'}
                </button>
              </div>
            )}
          </div>
        </header>
        {children}
      </div>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-white md:hidden" aria-label="Staff">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${primary.length + (overflow.length > 0 ? 1 : 0)}, minmax(0, 1fr))` }}>
          {primary.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.hash, hash) || Boolean(item.children?.some((child) => isNavActive(child.hash, hash)));
            const href = item.children ? undefined : item.hash;
            const className = `flex min-h-11 w-full flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] ${active ? 'border-t-2 border-leaf font-semibold text-leaf' : 'text-ink'}`;
            return (
              <li key={item.label}>
                {item.children ? (
                  <button type="button" className={className} onClick={() => setMoreOpen((open) => !open)}>
                    <Icon className="h-5 w-5" aria-hidden />
                    {item.label}
                  </button>
                ) : (
                  <a href={href} className={className}>
                    <Icon className="h-5 w-5" aria-hidden />
                    {item.label}
                  </a>
                )}
              </li>
            );
          })}
          {overflow.length > 0 && (
            <li>
              <button type="button" className="flex min-h-11 w-full flex-col items-center justify-center gap-0.5 px-1 py-1 text-[10px] text-ink" aria-label="More" onClick={() => setMoreOpen((open) => !open)}>
                <Menu className="h-5 w-5" aria-hidden />
                More
              </button>
            </li>
          )}
        </ul>
        {moreOpen && (
          <div className="max-h-64 overflow-y-auto border-t border-ink/10 bg-[#251A10] p-3 text-[#FCFBF1]">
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

export function AdminLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
