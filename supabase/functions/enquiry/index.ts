import { assertServiceConfig, handle } from '../_shared/lead.ts';

assertServiceConfig();

Deno.serve((req) => handle('enquiry', req));
