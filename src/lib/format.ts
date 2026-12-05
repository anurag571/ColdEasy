const ist = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Staff-facing clock. Always India time, even when the browser is elsewhere. */
export function formatIst(iso: string): string {
  return ist.format(new Date(iso));
}

/** Paise to rupees with Indian grouping, for example ₹1,00,000. */
export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  const formatted = Number.isInteger(rupees) ? inrWhole.format(rupees) : inrPaise.format(rupees);
  return formatted.replace(/\u00a0/g, ' ').replace(/\u202f/g, ' ');
}
