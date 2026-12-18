/** @vitest-environment jsdom */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InfoTip } from '../components/admin/ui/InfoTip';
import { PageHelp } from '../components/admin/ui/PageHelp';
import { AdminCouponsPage } from '../pages/AdminCouponsPage';
import { AdminShopSettingsPage } from '../pages/AdminShopSettingsPage';
import { helpFieldKeys, helpFor, helpPageKeys, helpTexts, pageHelp } from './adminHelp';

const auth = vi.hoisted(() => ({ role: 'owner' }));
const saved = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  links: [] as { coupon_id: string; product_id: string }[],
  settings: null as Record<string, unknown> | null,
  invoked: '',
  rebuilds: 0,
  holdRebuild: null as Promise<void> | null,
}));

const COUPON_ID = '11111111-1111-1111-1111-111111111111';

function chain(data: unknown, maybe: unknown = data) {
  const self: Record<string, unknown> = {};
  const next = () => self;
  for (const name of ['select', 'order', 'eq', 'neq', 'is', 'in', 'update']) self[name] = next;
  self.maybeSingle = async () => ({ data: maybe, error: null });
  self.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
    Promise.resolve({ data, error: null, count: 0 }).then(resolve, reject);
  return self;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u1', email: 'ada@coldeasy.test' } } },
      }),
      getUser: async () => ({ data: { user: { id: 'u1', email: 'ada@coldeasy.test' } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal2' } }) },
    },
    from: (table: string) => {
      if (table === 'products') {
        return chain([{ id: 'prod-1', slug: 'mango', name: 'Mango cooler' }]);
      }
      if (table === 'coupons') {
        const self = chain([]);
        self.insert = (row: Record<string, unknown>) => {
          saved.row = row;
          return {
            select: () => ({
              single: async () => ({ data: { id: COUPON_ID }, error: null }),
            }),
          };
        };
        return self;
      }
      if (table === 'shop_settings') {
        return chain(null, {
          low_stock_default: 7,
          lead_response_hours: 24,
          pack_sla_hours: 24,
          data_request_days: 30,
          quote_discount_band_bps: 1000,
          checkout_enabled: false,
        });
      }
      if (table === 'site_rebuilds') {
        const self = chain([]);
        self.insert = async () => {
          saved.rebuilds += 1;
          return { error: null };
        };
        return self;
      }
      if (table === 'coupon_products') {
        const self = chain([]);
        self.delete = () => self;
        self.insert = async (rows: { coupon_id: string; product_id: string }[]) => {
          saved.links = rows;
          return { error: null };
        };
        return self;
      }
      return chain([], { role: auth.role, full_name: 'Ada' });
    },
    functions: {
      invoke: async (name: string) => {
        saved.invoked = name;
        if (saved.holdRebuild) await saved.holdRebuild;
        return { data: { ok: true, triggered: true }, error: null };
      },
    },
    rpc: async (name: string, args?: { p?: Record<string, unknown> }) => {
      if (name === 'admin_update_shop_settings') {
        saved.settings = args?.p ?? null;
        return { data: null, error: null };
      }
      if (name === 'admin_coupon_detail' && saved.row) {
        return {
          data: {
            coupon: {
              id: COUPON_ID,
              redeemed: 0,
              revenue_paise: 0,
              discount_given_paise: 0,
              ends_in_days: 30,
              notes: null,
              ...saved.row,
            },
            products: saved.links.map((link) => link.product_id),
            orders: [],
            by_source: [],
          },
          error: null,
        };
      }
      return { data: [], error: null };
    },
  },
}));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith('.ts') || path.endsWith('.tsx') ? [path] : [];
  });
}

function words(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const REQUIRED_FIELDS = [
  'coupons.code',
  'coupons.campaign',
  'coupons.kind',
  'coupons.percent',
  'coupons.cap',
  'coupons.flat',
  'coupons.uses',
  'coupons.days',
  'coupons.starts',
  'coupons.ends',
  'coupons.minOrder',
  'coupons.perCustomer',
  'coupons.products',
  'coupons.firstOrder',
  'coupons.status',
  'coupons.page',
  'coupons.source',
  'coupons.linkCampaign',
  'products.price',
  'products.mrp',
  'products.floor',
  'products.gst',
  'products.hsn',
  'products.sku',
  'products.status',
  'products.publish',
  'products.photos',
  'quotes.validity',
  'quotes.advance',
  'quotes.discount',
  'quotes.place',
  'quotes.send',
  'quotes.revise',
  'orders.status',
  'orders.paid',
  'orders.utr',
  'orders.proof',
  'orders.verify',
  'orders.refund',
  'dealers.status',
  'dealers.tier',
  'dealers.exclusive',
  'dealers.activate',
  'dealers.documents',
  'leads.status',
  'leads.followUp',
  'leads.owner',
  'leads.convert',
  'leads.quote',
  'customers.dealer',
  'team.role',
  'team.signin',
  'settings.privacyDays',
  'privacy.due',
];

const REQUIRED_PAGES = [
  'home',
  'coupons',
  'products',
  'quotes',
  'orders',
  'payments',
  'dealers',
  'leads',
  'customers',
  'team',
  'settings',
  'alerts',
  'privacy',
  'account',
];

describe('admin help copy', () => {
  it('keeps every help key used on a page in the copy file', () => {
    const root = join(process.cwd(), 'src');
    const usedFields = new Set<string>();
    const usedPages = new Set<string>();
    for (const path of [...files(join(root, 'pages')), ...files(join(root, 'components'))]) {
      if (path.includes('.test.')) continue;
      const source = readFileSync(path, 'utf8');
      for (const match of source.matchAll(/helpKey="([^"]+)"/g)) usedFields.add(match[1]);
      for (const match of source.matchAll(/pageKey="([^"]+)"/g)) usedPages.add(match[1]);
    }
    const fields = new Set(helpFieldKeys());
    const pages = new Set(helpPageKeys());
    expect([...usedFields].filter((key) => !fields.has(key))).toEqual([]);
    expect([...usedPages].filter((key) => !pages.has(key))).toEqual([]);
    for (const key of REQUIRED_FIELDS) expect(usedFields.has(key), key).toBe(true);
    for (const key of REQUIRED_PAGES) expect(usedPages.has(key), key).toBe(true);
    const home = readFileSync(join(root, 'pages/AdminHomePage.tsx'), 'utf8');
    const homeKeys = [...home.matchAll(/key: '([^']+)'/g)].map((match) => match[1]);
    expect(homeKeys.length).toBeGreaterThan(10);
    for (const key of homeKeys) expect(helpFor(`home.${key}`)?.hint, key).toBeTruthy();
  });

  it('stays short, plain, and role-aware', () => {
    const banned = /\b(paise|rpc|rls|bps|slug|token)\b/i;
    for (const text of helpTexts()) {
      expect(text, text).not.toMatch(banned);
      expect(words(text), text).toBeLessThanOrEqual(40);
    }
    for (const key of helpFieldKeys()) {
      const copy = helpFor(key);
      if (copy?.hint) expect(words(copy.hint), `${key} hint`).toBeLessThanOrEqual(13);
      if (copy?.info) expect(words(copy.info), `${key} info`).toBeLessThanOrEqual(40);
    }
    for (const page of helpPageKeys()) {
      const bullets = pageHelp(page);
      expect(bullets.length, page).toBeGreaterThanOrEqual(3);
      expect(bullets.length, page).toBeLessThanOrEqual(6);
    }
    expect(helpFor('coupons.percent', 'marketing')?.info).toBe(
      'Up to 15% you can activate yourself; above that the owner must activate. Example: 10% of Rs 8,000 is Rs 800.',
    );
    expect(helpFor('coupons.cap')?.info).toContain('Rs 8,000');
    expect(helpFor('coupons.cap')?.info).toContain('Rs 500');
    expect(helpFor('products.gst')?.info).toContain('Confirm with your CA');
    expect(helpFor('products.hsn')?.info).toContain('Confirm with your CA');
  });
});

describe('InfoTip', () => {
  afterEach(() => cleanup());

  it('opens on click and on focus, and closes on Escape', () => {
    render(<InfoTip helpKey="coupons.cap" />);
    const button = screen.getByRole('button', { name: 'About Cap' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.focus(button);
    expect(screen.getByRole('tooltip').textContent).toContain('Rs 8,000');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.click(button);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    expect(button.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});

describe('PageHelp', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => cleanup());

  it('remembers open and closed for that page', () => {
    const first = render(<PageHelp pageKey="orders" />);
    const button = screen.getByRole('button', { name: /How this page works/ });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/Pending payment is waiting/)).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(localStorage.getItem('ce_admin_help:orders')).toBe('open');
    first.unmount();

    render(<PageHelp pageKey="orders" />);
    expect(
      screen.getByRole('button', { name: /How this page works/ }).getAttribute('aria-expanded'),
    ).toBe('true');
    expect(screen.getByText(/Pending payment is waiting/)).toBeTruthy();
  });
});

describe('coupon form help', () => {
  beforeEach(() => {
    auth.role = 'owner';
    saved.row = null;
    saved.links = [];
    window.history.pushState({}, '', '/#/admin/coupons/new');
  });

  afterEach(() => cleanup());

  async function openNewCoupon() {
    render(<AdminCouponsPage />);
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Activate' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  }

  it('shows help on every field and updates the summary as you type', async () => {
    await openNewCoupon();
    for (const name of [
      'Code',
      'Campaign',
      'Kind',
      'Percent',
      'Cap',
      'Uses',
      'Days',
      'Notes',
      'Minimum order',
      'Uses per customer',
      'Starts',
      'Ends',
      'Applies to',
      'First order only',
      'Status',
      'Page',
      'Source',
      'Campaign name',
    ]) {
      expect(screen.getByRole('button', { name: `About ${name}` }), name).toBeTruthy();
    }
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'mango10' } });
    expect(screen.getByText(/MANGO10 takes 10% off, up to Rs 500/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'About Cap' }));
    expect(screen.getByRole('tooltip').textContent).toContain('Rs 500');
    fireEvent.click(screen.getByRole('button', { name: 'About Cap' }));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('swaps to a flat amount and saves the extra rules onto the coupon', async () => {
    await openNewCoupon();
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'flat' } });
    expect(screen.queryByLabelText('Percent')).toBeNull();
    expect(screen.queryByLabelText('Cap (Rs)')).toBeNull();
    fireEvent.change(screen.getByLabelText('Flat amount (Rs)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Minimum order (Rs)'), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('Uses per customer'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Applies to'), { target: { value: 'products' } });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Mango cooler' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'First order only' }));
    expect(screen.getByText(/Rs 500 off/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'MANGO10' } });
    fireEvent.change(screen.getByLabelText('Campaign'), { target: { value: 'Mango launch' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    const shown = (name: string) =>
      screen.getByText(name, { selector: 'dt' }).parentElement?.textContent ?? '';
    await waitFor(() => expect(shown('Minimum order')).toContain('Rs 250'));
    expect(shown('Uses per customer')).toContain('2');
    expect(shown('Applies to')).toContain('Mango cooler');
    expect(shown('First order only')).toContain('Yes');
    expect(saved.row).toMatchObject({
      kind: 'flat',
      flat_paise: 50000,
      percent_bps: null,
      max_discount_paise: null,
      min_order_paise: 25000,
      max_per_mobile: 2,
      applies_to: 'products',
      first_order_only: true,
      status: 'draft',
    });
    expect(saved.links).toEqual([{ coupon_id: COUPON_ID, product_id: 'prod-1' }]);
  });

  it('asks marketing to send a large percent to the owner', async () => {
    auth.role = 'marketing';
    await openNewCoupon();
    expect(screen.getByRole('button', { name: 'About Percent' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'About Percent' }));
    expect(screen.getByRole('tooltip').textContent).toContain(
      'Up to 15% you can activate yourself; above that the owner must activate',
    );
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'MANGO20' } });
    fireEvent.change(screen.getByLabelText('Campaign'), { target: { value: 'Mango launch' } });
    fireEvent.change(screen.getByLabelText('Percent'), { target: { value: '20' } });
    expect(screen.getByText('Above 15% the owner must activate.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send to owner' }));
    await waitFor(() => expect(saved.row?.status).toBe('draft'));
    expect(saved.row?.percent_bps).toBe(2000);
    expect(screen.queryByRole('button', { name: 'Activate' })).toBeNull();
  });

  it('keeps an empty campaign off the database', async () => {
    await openNewCoupon();
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'MANGO10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByLabelText('Campaign').getAttribute('aria-required')).toBe('true');
    expect(await screen.findByText('Campaign name is needed (2 to 80 characters).')).toBeTruthy();
    expect(screen.getByText('Fix 1 field above')).toBeTruthy();
    expect(document.activeElement).toBe(document.getElementById('coupon-campaign'));
    expect(saved.row).toBeNull();
  });

  it('shows a percent above 50 on the field', async () => {
    await openNewCoupon();
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'MANGO10' } });
    fireEvent.change(screen.getByLabelText('Campaign'), { target: { value: 'Mango launch' } });
    fireEvent.change(screen.getByLabelText('Percent'), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Percent must be from 1 to 50.')).toBeTruthy();
    expect(saved.row).toBeNull();
  });
});

describe('shop settings', () => {
  beforeEach(() => {
    auth.role = 'owner';
    saved.settings = null;
    saved.invoked = '';
    saved.rebuilds = 0;
    saved.holdRebuild = null;
    window.history.pushState({}, '', '/#/admin/settings/shop');
  });

  afterEach(() => cleanup());

  it('confirms before online checkout and saves it with the preview button', async () => {
    render(<AdminShopSettingsPage />);
    await screen.findByDisplayValue('7');
    const checkout = () => screen.getByRole('switch', { name: 'Online checkout' });
    expect(checkout().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(checkout());
    expect(screen.getByRole('dialog', { name: 'Turn online checkout on?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(checkout().getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(checkout());
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(checkout().getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('On: customers can pay on the site')).toBeTruthy();
    expect(screen.getByText('Not saved yet')).toBeTruthy();
    fireEvent.click(checkout());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(checkout().getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText('Not saved yet')).toBeNull();
    fireEvent.click(checkout());
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(screen.getByText(/can't pay online/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update Google & share previews now' }));
    await waitFor(() => expect(saved.invoked).toBe('site-rebuild'));
    expect(screen.getByText('Search listing updates in about 10 minutes.')).toBeTruthy();
    expect(saved.rebuilds).toBe(1);
    expect(
      screen.getByText('Happens on its own within 10 minutes after a price or product change.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(saved.settings?.checkout_enabled).toBe(true));
    expect(screen.queryByText('Not saved yet')).toBeNull();
  });

  it('queues one preview update when the button is clicked twice', async () => {
    let release: () => void = () => {};
    saved.holdRebuild = new Promise((resolve) => {
      release = resolve;
    });
    render(<AdminShopSettingsPage />);
    await screen.findByDisplayValue('7');
    const button = screen.getByRole('button', { name: 'Update Google & share previews now' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(saved.rebuilds).toBe(1);
    expect(
      (screen.getByRole('button', { name: 'Queuing update...' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    release();
    await waitFor(() => expect(saved.invoked).toBe('site-rebuild'));
    expect(saved.rebuilds).toBe(1);
    expect(screen.getByText('Search listing updates in about 10 minutes.')).toBeTruthy();
  });
});
