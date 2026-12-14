/** Exact decimal <-> base-unit conversion with bigint. No floating point for money. */

export function parseAmount(input: string, decimals: number): bigint | null {
  const text = input.trim().replace(/,/g, '');
  if (!/^\d*(\.\d*)?$/.test(text) || text === '' || text === '.') return null;
  const [whole, frac = ''] = text.split('.');
  if (frac.length > decimals) return null;
  const padded = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole || '0') * 10n ** BigInt(decimals) + BigInt(padded || '0');
}

export function formatAmount(units: bigint, decimals: number, maxFraction = decimals): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  let frac = decimals > 0 ? (abs % base).toString().padStart(decimals, '0') : '';
  if (maxFraction < decimals) frac = frac.slice(0, maxFraction);
  frac = frac.replace(/0+$/, '');
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (negative ? '-' : '') + wholeStr + (frac ? '.' + frac : '');
}

/** Plain string for an input box: no thousands separators. */
export function toInputString(units: bigint, decimals: number): string {
  return formatAmount(units, decimals).replace(/,/g, '');
}

export const LAMPORTS_PER_SOL = 1_000_000_000n;
export const SOL_DECIMALS = 9;
