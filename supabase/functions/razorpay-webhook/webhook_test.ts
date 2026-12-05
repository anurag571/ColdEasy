import { assertEquals } from 'jsr:@std/assert';
import { handleWebhook } from './index.ts';

type EventRow = {
  id: string;
  event: string;
  payload: unknown;
  outcome: string | null;
  error: string | null;
  processed_at: string | null;
};

type RpcReply = { data: unknown; error: { message: string } | null };

function memoryClient(reply: (name: string) => RpcReply) {
  const rows = new Map<string, EventRow>();
  let rpcCalls = 0;
  function update(patch: Partial<EventRow>) {
    const filters: { id?: string; replayable?: boolean } = {};
    const run = () => {
      const row = filters.id ? rows.get(filters.id) : undefined;
      if (!row) return { data: [] as { id: string }[], error: null };
      if (filters.replayable && !(row.outcome == null || row.outcome === 'error')) {
        return { data: [] as { id: string }[], error: null };
      }
      Object.assign(row, patch);
      return { data: [{ id: row.id }], error: null };
    };
    const builder = {
      eq(_column: string, value: string) {
        filters.id = value;
        return builder;
      },
      or(filtersText: string) {
        filters.replayable = filtersText === 'outcome.is.null,outcome.eq.error';
        return builder;
      },
      select() {
        return builder;
      },
      then(resolve: (value: { data: { id: string }[]; error: null }) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve(run()).then(resolve, reject);
      },
    };
    return builder;
  }
  const client = {
    rows,
    rpcCalls: () => rpcCalls,
    from(table: string) {
      if (table !== 'webhook_events') throw new Error(table);
      return {
        insert(row: Record<string, unknown>) {
          const id = String(row.id);
          if (rows.has(id)) return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate' } });
          rows.set(id, {
            id,
            event: String(row.event),
            payload: row.payload,
            outcome: null,
            error: null,
            processed_at: null,
          });
          return Promise.resolve({ data: null, error: null });
        },
        select() {
          return {
            eq(_column: string, id: string) {
              return {
                maybeSingle: () => Promise.resolve({ data: rows.get(id) ?? null, error: null }),
              };
            },
          };
        },
        update,
      };
    },
    rpc(name: string) {
      rpcCalls += 1;
      return Promise.resolve(reply(name));
    },
  };
  return client;
}

function capturedBody() {
  return {
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 424000, status: 'captured' } } },
  };
}

async function post(eventId: string, client: ReturnType<typeof memoryClient>, notifyPaid?: (orderId: string) => Promise<void>) {
  return handleWebhook(
    new Request('https://example.test/functions/v1/razorpay-webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': 'test', 'x-razorpay-event-id': eventId },
      body: JSON.stringify(capturedBody()),
    }),
    { client: client as never, notifyPaid, verify: async () => true },
  );
}

Deno.test('a database error is stored and returned as 500', async () => {
  const client = memoryClient(() => ({ data: null, error: { message: 'db down' } }));
  const response = await post('evt_db', client);
  assertEquals(response.status, 500);
  assertEquals(client.rows.get('evt_db')?.outcome, 'error');
});

Deno.test('an errored event is retried and a settled event is not', async () => {
  let fail = true;
  let sent = 0;
  const client = memoryClient(() => (fail ? { data: null, error: { message: 'db down' } } : { data: { ok: true }, error: null }));
  const first = await post('evt_retry', client, async () => {
    sent += 1;
  });
  assertEquals(first.status, 500);
  assertEquals(client.rows.get('evt_retry')?.outcome, 'error');

  fail = false;
  const second = await post('evt_retry', client, async () => {
    sent += 1;
  });
  assertEquals(second.status, 200);
  assertEquals(client.rows.get('evt_retry')?.outcome, 'ok');
  assertEquals(client.rpcCalls(), 2);
  assertEquals(sent, 1);

  const third = await post('evt_retry', client, async () => {
    sent += 1;
  });
  assertEquals(third.status, 200);
  assertEquals(client.rpcCalls(), 2);
  assertEquals(sent, 1);
});

Deno.test('an already-paid capture does not send another confirmation', async () => {
  const client = memoryClient(() => ({ data: { ok: true, already: true }, error: null }));
  let sent = 0;
  const response = await post('evt_already', client, async () => {
    sent += 1;
  });
  assertEquals(response.status, 200);
  assertEquals(sent, 0);
  assertEquals(client.rows.get('evt_already')?.outcome, 'ok');
});

Deno.test('an unknown order is ignored and acknowledged', async () => {
  const client = memoryClient(() => ({ data: { error: 'unknown_order' }, error: null }));
  const response = await post('evt_unknown', client);
  assertEquals(response.status, 200);
  assertEquals(client.rows.get('evt_unknown')?.outcome, 'ignored:unknown_order');
});
