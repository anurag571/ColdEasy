/** GST-inclusive quotation money. Paise only. Matches app.line_taxable_paise. */

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n] ?? 'zero';
  const ten = TENS[Math.floor(n / 10)] ?? '';
  const one = n % 10;
  return one ? `${ten}-${ONES[one]}` : ten;
}

function threeDigits(n: number): string {
  if (n < 100) return twoDigits(n);
  const hundred = `${ONES[Math.floor(n / 100)]} hundred`;
  const rest = n % 100;
  return rest ? `${hundred} and ${twoDigits(rest)}` : hundred;
}

function rupeeWords(rupees: number): string {
  const crore = Math.floor(rupees / 10000000);
  let rest = rupees % 10000000;
  const lakh = Math.floor(rest / 100000);
  rest %= 100000;
  const thousand = Math.floor(rest / 1000);
  rest %= 1000;
  const parts: string[] = [];
  if (crore) parts.push(`${threeDigits(crore)} crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(' ');
}

export function amountInWords(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) {
    throw new Error('Amount must be whole paise');
  }
  const rupees = Math.floor(paise / 100);
  const coins = paise % 100;
  const words = rupees === 0 ? 'zero' : rupeeWords(rupees);
  const head = `${words[0]!.toUpperCase()}${words.slice(1)} ${rupees === 1 ? 'rupee' : 'rupees'}`;
  if (coins === 0) return head;
  return `${head} and ${twoDigits(coins)} paise`;
}

export function taxablePaise(lineTotalPaise: number, rateBps: number): number {
  if (rateBps === 0) return lineTotalPaise;
  return Math.round((lineTotalPaise * 10000) / (10000 + rateBps));
}

export function inclFromExclPaise(exclPaise: number, rateBps: number): number {
  return Math.round((exclPaise * (10000 + rateBps)) / 10000);
}

/** Staff type rupees. Quotes still store paise. */
export function rupeesInputFromPaise(paise: number): string {
  if (!Number.isFinite(paise)) return '';
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

export function paiseFromRupeeInput(value: string): number {
  const rupees = Number(value);
  if (!Number.isFinite(rupees) || rupees < 0) return 0;
  return Math.round(rupees * 100);
}

export function gstSplit(gstPaise: number, placeOfSupply: string): { cgst: number; sgst: number; igst: number } {
  if (placeOfSupply === '36') {
    const cgst = Math.floor(gstPaise / 2);
    return { cgst, sgst: gstPaise - cgst, igst: 0 };
  }
  return { cgst: 0, sgst: 0, igst: gstPaise };
}
