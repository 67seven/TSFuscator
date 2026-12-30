const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function toBase36(n: number): string {
  if (n === 0) return '0';
  let s = '';
  while (n > 0) { s = DIGITS[n % 36] + s; n = Math.floor(n / 36); }
  return s;
}

export function compressedToString(codes: number[]): string {
  let out = '';
  for (const n of codes) {
    const b = toBase36(n);
    out += toBase36(b.length) + b;
  }
  return out;
}
