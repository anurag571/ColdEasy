export function packingSlipLines(order: {
  orderNo: string;
  shipName: string;
  shipLine1: string;
  city: string;
  state: string;
  pin: string;
}): string[] {
  return [order.shipName, order.shipLine1, `${order.city}, ${order.state} ${order.pin}`, `Order ${order.orderNo}`];
}

export function PackingSlip({ order }: { order: Parameters<typeof packingSlipLines>[0] }) {
  return (
    <article className="packing-slip">
      <h1>Packing slip</h1>
      {packingSlipLines(order).map((line) => <p key={line}>{line}</p>)}
    </article>
  );
}
