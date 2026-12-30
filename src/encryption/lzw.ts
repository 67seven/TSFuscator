export function lzwEncode(input: number[]): number[] {
  const dict = new Map<string, number>();
  for (let i = 0; i < 256; i++) dict.set(String.fromCharCode(i), i);
  let next = 256, w = '';
  const out: number[] = [];
  for (const b of input) {
    const wc = w + String.fromCharCode(b);
    if (dict.has(wc)) w = wc;
    else { out.push(dict.get(w)!); dict.set(wc, next++); w = String.fromCharCode(b); }
  }
  if (w) out.push(dict.get(w)!);
  return out;
}

export function lzwDecode(codes: number[]): number[] {
  const dict = new Map<number, number[]>();
  for (let i = 0; i < 256; i++) dict.set(i, [i]);
  let next = 256, prev: number[] | null = null;
  const out: number[] = [];
  for (const c of codes) {
    let entry = dict.get(c);
    if (!entry) {
      if (c === next && prev) entry = [...prev, prev[0]];
      else throw new Error(`LZW: bad code ${c}`);
    }
    out.push(...entry);
    if (prev) dict.set(next++, [...prev, entry[0]]);
    prev = entry;
  }
  return out;
}
