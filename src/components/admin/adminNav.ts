import {
  Bell,
  Building2,
  ClipboardList,
  FileText,
  Truck,
  Home,
  Inbox,
  Package,
  ScrollText,
  Settings,
  Shield,
  Store,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type AdminRole = 'owner' | 'operations' | 'marketing' | 'support' | 'reviewer' | 'developer';

export type NavItem = {
  label: string;
  hash: string;
  roles: AdminRole[];
  icon: LucideIcon;
  children?: NavItem[];
};

const STAFF: AdminRole[] = ['owner', 'operations', 'marketing', 'support', 'reviewer', 'developer'];

/**
 * One list for the shell. Later prompts add entries here.
 * A developer is treated as owner, matching app.current_admin_role() on staging.
 */
export const ADMIN_NAV: NavItem[] = [
  { label: 'Home', hash: '#/admin', roles: STAFF, icon: Home },
  { label: 'Leads', hash: '#/admin/leads', roles: ['owner', 'operations', 'marketing', 'support'], icon: Inbox },
  { label: 'Quotes', hash: '#/admin/quotes', roles: ['owner', 'operations', 'support'], icon: FileText },
  { label: 'Orders', hash: '#/admin/orders', roles: ['owner', 'operations', 'support'], icon: Truck },
  { label: 'Customers', hash: '#/admin/customers', roles: ['owner', 'operations', 'support'], icon: Building2 },
  { label: 'Dealers', hash: '#/admin/dealers', roles: ['owner', 'operations', 'marketing', 'support'], icon: Store },
  { label: 'Products', hash: '#/admin/products', roles: ['owner', 'operations', 'marketing', 'support'], icon: Package },
  { label: 'Coupons', hash: '#/admin/coupons', roles: ['owner', 'operations', 'marketing', 'support'], icon: Ticket },
  { label: 'Inventory', hash: '#/admin/inventory', roles: ['owner', 'operations', 'support'], icon: ClipboardList },
  { label: 'Team', hash: '#/admin/team', roles: ['owner'], icon: Users },
  { label: 'Audit', hash: '#/admin/audit', roles: ['owner', 'operations'], icon: ScrollText },
  { label: 'Privacy', hash: '#/admin/privacy', roles: ['owner'], icon: Shield },
  {
    label: 'Settings',
    hash: '#/admin/settings',
    roles: ['owner'],
    icon: Settings,
    children: [
      { label: 'Alerts', hash: '#/admin/settings/alerts', roles: ['owner'], icon: Bell },
      { label: 'Shop settings', hash: '#/admin/settings/shop', roles: ['owner'], icon: Store },
      { label: 'Dealer tiers', hash: '#/admin/settings/dealer-tiers', roles: ['owner'], icon: Store },
      { label: 'Customer types', hash: '#/admin/settings/customer-types', roles: ['owner'], icon: Users },
    ],
  },
];

function allows(roles: AdminRole[], role: string): boolean {
  if (roles.includes(role as AdminRole)) return true;
  return role === 'developer' && roles.includes('owner');
}

export function navForRole(role: string): NavItem[] {
  return ADMIN_NAV.flatMap((item) => {
    const children = item.children?.filter((child) => allows(child.roles, role));
    const visible = allows(item.roles, role) || (children && children.length > 0);
    if (!visible) return [];
    return [{ ...item, children }];
  });
}

export function isNavActive(itemHash: string, currentHash: string): boolean {
  const path = currentHash.split('?')[0];
  if (itemHash === '#/admin') return path === '#/admin' || path === '#admin';
  return path === itemHash || path.startsWith(`${itemHash}/`);
}
