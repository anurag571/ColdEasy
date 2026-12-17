import { handleQuotes } from '../supabase/functions/admin-quotes/quotes.ts';
import { productionDeps as quoteDeps } from '../supabase/functions/admin-quotes/index.ts';
import { handleQuotePublic } from '../supabase/functions/quote-public/quotePublic.ts';
import { productionDeps as publicDeps } from '../supabase/functions/quote-public/index.ts';
import { handleOrders } from '../supabase/functions/admin-orders/orders.ts';
import { productionDeps as orderDeps } from '../supabase/functions/admin-orders/index.ts';
import { handleTeam } from '../supabase/functions/admin-team/team.ts';
import { productionDeps as teamDeps } from '../supabase/functions/admin-team/index.ts';
import { handleOrderStatus } from '../supabase/functions/order-status/index.ts';
import { handleCheckout } from '../supabase/functions/checkout/index.ts';
import { handleVerify } from '../supabase/functions/checkout-verify/index.ts';
import { handleDealers } from '../supabase/functions/admin-dealers/dealers.ts';
import { productionDeps as dealerDeps } from '../supabase/functions/admin-dealers/index.ts';
import { handle as handleLead } from '../supabase/functions/_shared/lead.ts';

const port = 8787;

Deno.serve({ port, hostname: '127.0.0.1' }, (req) => {
  const path = new URL(req.url).pathname.replace(/^\/functions\/v1/, '');
  if (path === '/admin-quotes') return handleQuotes(req, quoteDeps(req));
  if (path === '/quote-public') return handleQuotePublic(req, publicDeps());
  if (path === '/admin-orders') return handleOrders(req, orderDeps(req));
  if (path === '/admin-team') return handleTeam(req, teamDeps(req));
  if (path === '/admin-dealers') return handleDealers(req, dealerDeps(req));
  if (path === '/enquiry') return handleLead('enquiry', req);
  if (path === '/order-status') return handleOrderStatus(req);
  if (path === '/checkout') return handleCheckout(req);
  if (path === '/checkout-verify') return handleVerify(req);
  return new Response(JSON.stringify({ error: 'not_found' }), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  });
});
