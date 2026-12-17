/** GST-inclusive dealer price in paise, rounded to the rupee. */
export function dealerPricePaise(input: {
  cataloguePaise: number;
  discountBps: number;
  overridePaise?: number | null;
  floorPaise?: number | null;
  mrpPaise?: number | null;
  sku: string;
}): { pricePaise: number } | { error: string } {
  const price = input.overridePaise != null
    ? input.overridePaise
    : Math.round((input.cataloguePaise * (10000 - input.discountBps)) / 10000 / 100) * 100;
  if (input.floorPaise != null && price < input.floorPaise) {
    return { error: `Dealer price for ${input.sku} is below the floor` };
  }
  if (input.mrpPaise != null && price > input.mrpPaise) {
    return { error: `Dealer price for ${input.sku} is above MRP` };
  }
  return { pricePaise: price };
}
