import { describe, expect, it } from 'vitest';
import { navForRole } from './adminNav';

function labels(role: string): string[] {
  return navForRole(role).map((item) => item.label);
}

describe('navForRole', () => {
  it('shows the owner the home, leads, inventory, and settings', () => {
    expect(labels('owner')).toEqual(['Home', 'Leads', 'Quotes', 'Orders', 'Customers', 'Dealers', 'Products', 'Coupons', 'Inventory', 'Team', 'Audit', 'Privacy', 'Settings']);
    expect(navForRole('owner').find((item) => item.label === 'Settings')?.children?.map((item) => item.label)).toEqual([
      'Alerts',
      'Shop settings',
      'Dealer tiers',
      'Customer types',
    ]);
  });

  it('lets operations adjust stock paths but not shop settings', () => {
    expect(labels('operations')).toEqual(['Home', 'Leads', 'Quotes', 'Orders', 'Customers', 'Dealers', 'Products', 'Coupons', 'Inventory', 'Audit']);
  });

  it('shows support inventory and hides settings', () => {
    expect(labels('support')).toEqual(['Home', 'Leads', 'Quotes', 'Orders', 'Customers', 'Dealers', 'Products', 'Coupons', 'Inventory']);
  });

  it('hides inventory from marketing', () => {
    expect(labels('marketing')).toEqual(['Home', 'Leads', 'Dealers', 'Products', 'Coupons']);
  });

  it('treats a developer like the owner', () => {
    expect(labels('developer')).toEqual(['Home', 'Leads', 'Quotes', 'Orders', 'Customers', 'Dealers', 'Products', 'Coupons', 'Inventory', 'Team', 'Audit', 'Privacy', 'Settings']);
  });
});
