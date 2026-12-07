const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Same mod-36 check as app.gstin_checksum_ok. Empty is not a GSTIN. */
export function gstinChecksumOk(gstin: string): boolean {
  const value = gstin.trim().toUpperCase();
  if (!GSTIN_RE.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const code = CHARS.indexOf(value[i] ?? '');
    const product = code * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  const check = (36 - (sum % 36)) % 36;
  return value[14] === CHARS[check];
}

export function indianMobileE164(raw: string): string | null {
  const compact = raw.replace(/[\s-]/g, '');
  const withCode = compact.startsWith('+91') ? compact : compact.startsWith('91') && compact.length === 12 ? `+${compact}` : `+91${compact.replace(/^0/, '')}`;
  return /^\+91[6-9][0-9]{9}$/.test(withCode) ? withCode : null;
}
