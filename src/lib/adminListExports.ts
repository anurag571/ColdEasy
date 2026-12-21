import { channelLabel, leadTypeLabel, orderLabel } from './format';
import { orgTypeLabel } from '../content/adminLabels';
import { customerSegmentLabel } from './customerSegment';
import type { ExportColumn, ExportTable } from './exportTable';

export const ORDER_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'order_no', label: 'Order' },
  { key: 'channel_label', label: 'Channel' },
  { key: 'status_label', label: 'Status' },
  { key: 'created_at', label: 'Created', format: 'date' },
  { key: 'customer_name', label: 'Customer' },
  { key: 'mobile', label: 'Mobile' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'pincode', label: 'Pincode' },
  { key: 'tracking_no', label: 'Tracking' },
  { key: 'total_paise', label: 'Total', format: 'money' },
  { key: 'paid_paise', label: 'Paid', format: 'money' },
];

export const LEAD_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'ref_no', label: 'Reference' },
  { key: 'type_label', label: 'Type' },
  { key: 'status_label', label: 'Status' },
  { key: 'created_at', label: 'Received', format: 'date' },
  { key: 'name', label: 'Name' },
  { key: 'mobile', label: 'Mobile' },
  { key: 'state', label: 'State' },
  { key: 'district', label: 'District' },
  { key: 'product_name', label: 'Product' },
];

export const QUOTE_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'quote_no', label: 'Quotation' },
  { key: 'org_name', label: 'Organisation' },
  { key: 'contact_name', label: 'Contact' },
  { key: 'org_type_label', label: 'Type' },
  { key: 'org_state', label: 'State' },
  { key: 'status_label', label: 'Status' },
  { key: 'total_paise', label: 'Total', format: 'money' },
  { key: 'valid_until', label: 'Valid until', format: 'date' },
  { key: 'owner_name', label: 'Created by' },
  { key: 'created_at', label: 'Created', format: 'date' },
];

export const CUSTOMER_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'kind_label', label: 'Kind' },
  { key: 'name', label: 'Name' },
  { key: 'segment_label', label: 'Customer type' },
  { key: 'can_message_label', label: 'Can message' },
  { key: 'phone', label: 'Phone' },
  { key: 'gstin', label: 'GSTIN' },
  { key: 'state', label: 'State' },
  { key: 'orders_label', label: 'Has orders' },
  { key: 'created_at', label: 'Added', format: 'date' },
];

export const DEALER_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'gstin', label: 'GSTIN' },
  { key: 'status_label', label: 'Status' },
  { key: 'tier_name', label: 'Tier' },
  { key: 'account_manager_name', label: 'Account manager' },
  { key: 'primary_contact_name', label: 'Contact' },
  { key: 'primary_contact_mobile', label: 'Mobile' },
  { key: 'agreement_end', label: 'Agreement ends', format: 'date' },
  { key: 'next_follow_up_on', label: 'Next follow-up', format: 'date' },
];

export const PAYMENT_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'order_no', label: 'Order' },
  { key: 'source_label', label: 'Source' },
  { key: 'status_label', label: 'Status' },
  { key: 'amount_paise', label: 'Amount', format: 'money' },
  { key: 'reference', label: 'Reference' },
  { key: 'received_on', label: 'Received', format: 'date' },
  { key: 'created_at', label: 'Recorded', format: 'date' },
];

export const PRODUCT_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'name', label: 'Product' },
  { key: 'status_label', label: 'Status' },
  { key: 'sku_list', label: 'SKU' },
  { key: 'updated_at', label: 'Updated', format: 'date' },
];

export const INVENTORY_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'product_name', label: 'Product' },
  { key: 'sku', label: 'SKU' },
  { key: 'variant_label', label: 'Variant' },
  { key: 'stock_qty', label: 'Stock', format: 'number' },
  { key: 'low_stock_at', label: 'Low at', format: 'number' },
  { key: 'status_label', label: 'Status' },
];

export const HISTORY_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'created_at', label: 'When', format: 'date' },
  { key: 'product_name', label: 'Product' },
  { key: 'sku', label: 'SKU' },
  { key: 'delta', label: 'Change', format: 'number' },
  { key: 'reason_label', label: 'Movement' },
  { key: 'actor_name', label: 'Staff' },
  { key: 'order_no', label: 'Order' },
  { key: 'note', label: 'Note' },
];

export const COUPON_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'code', label: 'Code' },
  { key: 'campaign', label: 'Campaign' },
  { key: 'status_label', label: 'Status' },
  { key: 'kind_label', label: 'Type' },
  { key: 'ends_at', label: 'Ends', format: 'date' },
  { key: 'redeemed', label: 'Uses', format: 'number' },
];

export const AUDIT_EXPORT_COLUMNS: ExportColumn[] = [
  { key: 'at', label: 'When', format: 'date' },
  { key: 'actor_name', label: 'Staff' },
  { key: 'action_label', label: 'Action' },
  { key: 'record_label', label: 'Record' },
];

function text(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  return value == null ? '' : String(value);
}

export function orderExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: ORDER_EXPORT_COLUMNS,
    rows: rows.map((row) => ({
      ...row,
      channel_label: channelLabel(text(row, 'channel')),
      status_label: orderLabel(text(row, 'status')),
    })),
  };
}

export function leadExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: LEAD_EXPORT_COLUMNS,
    rows: rows.map((row) => ({
      ...row,
      type_label: leadTypeLabel(text(row, 'type')),
      status_label: orderLabel(text(row, 'status')),
    })),
  };
}

export function quoteExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: QUOTE_EXPORT_COLUMNS,
    rows: rows.map((row) => ({
      ...row,
      org_type_label: orgTypeLabel(text(row, 'org_type')),
      status_label: orderLabel(text(row, 'status')),
    })),
  };
}

export function customerExportTable(rows: Record<string, unknown>[], leftOut = 0): ExportTable {
  const mapped: Record<string, unknown>[] = rows.map((row) => ({
    ...row,
    kind_label: text(row, 'kind') === 'organisation' ? 'Organisation' : 'Person',
    segment_label: customerSegmentLabel(row.segment) || 'Not set',
    can_message_label: row.can_message ? 'Yes' : 'No',
    orders_label: row.has_orders ? 'Yes' : 'No',
  }));
  if (leftOut > 0) {
    mapped.push({
      name: `Left out ${leftOut} ${leftOut === 1 ? 'person' : 'people'} who did not agree to marketing messages.`,
    });
  }
  return { columns: CUSTOMER_EXPORT_COLUMNS, rows: mapped };
}

export function dealerExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: DEALER_EXPORT_COLUMNS,
    rows: rows.map((row) => ({
      ...row,
      status_label: orderLabel(text(row, 'status')),
    })),
  };
}

export function paymentExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: PAYMENT_EXPORT_COLUMNS,
    rows: rows.map((row) => ({
      ...row,
      source_label: orderLabel(text(row, 'source')),
      status_label: orderLabel(text(row, 'status')),
    })),
  };
}

export function productExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: PRODUCT_EXPORT_COLUMNS,
    rows: rows.map((row) => {
      const variants = Array.isArray(row.product_variants) ? (row.product_variants as Record<string, unknown>[]) : [];
      const status = row.archived_at ? 'Archived' : row.is_published ? 'Published' : 'Hidden';
      return {
        ...row,
        status_label: status,
        sku_list: variants.map((item) => String(item.sku ?? '')).filter(Boolean).join(', '),
      };
    }),
  };
}

export function inventoryExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: INVENTORY_EXPORT_COLUMNS,
    rows: rows.map((row) => ({ ...row, status_label: orderLabel(text(row, 'status')) })),
  };
}

export function historyExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: HISTORY_EXPORT_COLUMNS,
    rows: rows.map((row) => ({ ...row, reason_label: orderLabel(text(row, 'reason')) })),
  };
}

export function couponExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: COUPON_EXPORT_COLUMNS,
    rows: rows.map((row) => ({
      ...row,
      status_label: orderLabel(text(row, 'status')),
      kind_label: text(row, 'kind') === 'flat' ? 'Flat rupees' : 'Percent',
    })),
  };
}

const RECORD_LABELS: Record<string, string> = {
  products: 'Products',
  product_variants: 'Product variants',
  product_specs: 'Product specs',
  product_highlights: 'Highlights',
  faqs: 'FAQs',
  stock_movements: 'Stock movements',
  orders: 'Orders',
  order_items: 'Order items',
  order_events: 'Order events',
  payments: 'Payments',
  quotes: 'Quotes',
  leads: 'Leads',
  lead_notes: 'Lead notes',
};

export function auditExportTable(rows: Record<string, unknown>[]): ExportTable {
  return {
    columns: AUDIT_EXPORT_COLUMNS,
    rows: rows.map((row) => ({
      ...row,
      action_label: orderLabel(text(row, 'action')),
      record_label: RECORD_LABELS[text(row, 'table_name')] ?? 'Record',
    })),
  };
}

export const RECORD_FILTER_OPTIONS = Object.entries(RECORD_LABELS).map(([value, label]) => ({ value, label }));
