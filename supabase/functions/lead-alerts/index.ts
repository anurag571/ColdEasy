import { handleLeadAlerts } from '../_shared/alerts.ts';

Deno.serve((req) => handleLeadAlerts(req));
