-- New order status. Enum values cannot be added in the same transaction as the
-- migration that uses them, so this file is only the value.
alter type public.order_status add value if not exists 'part_paid' after 'pending_payment';
