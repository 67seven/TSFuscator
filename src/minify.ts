export function minifyLua(src: string): string {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  let lastChar = '';
  let sawWhitespace = false;
  const isIdentChar = (c: string): boolean => /[A-Za-z0-9_]/.test(c);
  const needsSpace = (prev: string, next: string): boolean => {
    if (!prev || !next) return false;
    if (isIdentChar(prev) && isIdentChar(next)) return true;
    if (prev === '.' && next === '.') return true;
    if (prev === '-' && next === '-') return true;
    if (prev === '[' && (next === '[' || next === '=')) return true;
    if (prev === '=' && next === ']') return true;
    if (/[0-9]/.test(prev) && next === '.') return true;
    return false;
  };
  const push = (ch: string): void => {
    if (sawWhitespace && needsSpace(lastChar, ch)) out.push(' ');
    out.push(ch);
    lastChar = ch;
    sawWhitespace = false;
  };
  while (i < n) {
    const c = src[i];
    if (c === '-' && src[i+1] === '-' && src[i+2] === '[') {
      let eq = 0, j = i + 3;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        const close = ']' + '='.repeat(eq) + ']';
        const end = src.indexOf(close, j + 1);
        i = end >= 0 ? end + close.length : n;
        sawWhitespace = true;
        continue;
      }
    }
    if (c === '-' && src[i+1] === '-') {
      let j = i + 2;
      while (j < n && src[j] !== '\n') j++;
      i = j;
      sawWhitespace = true;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      push(c); i++;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\' && i + 1 < n) { push(ch); push(src[i+1]); i += 2; continue; }
        push(ch); i++;
        if (ch === quote) break;
      }
      continue;
    }
    if (c === '[' && (src[i+1] === '[' || src[i+1] === '=')) {
      let eq = 0, j = i + 1;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        const close = ']' + '='.repeat(eq) + ']';
        const end = src.indexOf(close, j + 1);
        if (end >= 0) {
          const chunk = src.slice(i, end + close.length);
          for (const ch of chunk) push(ch);
          i = end + close.length;
          continue;
        }
      }
    }
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { sawWhitespace = true; i++; continue; }
    push(c);
    i++;
  }
  return out.join('');
}
