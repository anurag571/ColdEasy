-- submit_lead is security invoker, so it runs as service_role.
-- contacts, consents, and leads were granted only to authenticated staff.
-- The signup function then failed with 42501 permission denied for table contacts.

grant select, insert, update on public.contacts to service_role;
grant select, insert on public.consents to service_role;
grant select, insert on public.leads to service_role;
grant select on public.products to service_role;
