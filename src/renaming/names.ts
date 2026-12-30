const CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function encodeName(n: number): string {
  let s = '', x = n;
  do {
    s = CHARS[x % CHARS.length] + s;
    x = Math.floor(x / CHARS.length);
  } while (x > 0);
  return '_' + s;
}
