const fs = require('fs');
let s = fs.readFileSync('src/obfuscator.ts', 'utf8');

// Add the minifier at the very end of obfuscate(), just before return.
// Matches: `return wrapPass(loader, { minify, decoy });` and similar.
const marker = /^(.*)(return wrapPass\([^;]+\);)/m;

if (!s.includes('minifyLua(')) {
  // 1. Wrap every return in obfuscate() with minifyLua when minify=true
  s = s.replace(
    /return wrapPass\(([^)]+)\);/g,
    "const __out = wrapPass($1); return minify ? minifyLua(__out) : __out;"
  );
  s = s.replace(
    /return minify \? wrapped : wrapped \+ '\\n';/,
    "return minify ? minifyLua(wrapped) : wrapped + '\\n';"
  );
  s = s.replace(
    /if \(!wrap\) return minify \? wrapped : wrapped \+ '\\n';/,
    "if (!wrap) { const __o = minify ? minifyLua(wrapped) : wrapped + '\\n'; return __o; }"
  );

  // 2. Append the minifier helper at the end
  s += `

// ─── Final-pass Lua minifier ─────────────────────────────────────
// Collapses whitespace in the final output, respecting string literals
// and removing spaces that would merge two tokens.
function minifyLua(src: string): string {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  let lastChar = '';

  const isIdentChar = (c: string): boolean => /[A-Za-z0-9_]/.test(c);

  const needsSpace = (prev: string, next: string): boolean => {
    if (!prev || !next) return false;
    if (isIdentChar(prev) && isIdentChar(next)) return true;
    if (prev === '.' && next === '.') return true;
    if (prev === '-' && next === '-') return true;
    if (prev === '[' && (next === '[' || next === '=')) return true;
    if (prev === '=' && next === ']') return true;
    return false;
  };

  const push = (ch: string): void => {
    if (needsSpace(lastChar, ch)) out.push(' ');
    out.push(ch);
    lastChar = ch;
  };

  while (i < n) {
    const c = src[i];

    // Long comment --[[ ... ]]
    if (c === '-' && src[i+1] === '-' && src[i+2] === '[') {
      // Skip to matching ]]
      let eq = 0;
      let j = i + 3;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        j++;
        const close = ']' + '='.repeat(eq) + ']';
        const end = src.indexOf(close, j);
        if (end >= 0) { i = end + close.length; continue; }
        i = n; continue;
      }
    }

    // Line comment -- ... \n
    if (c === '-' && src[i+1] === '-') {
      let j = i + 2;
      while (j < n && src[j] !== '\\n') j++;
      i = j;
      continue;
    }

    // Short string "..." or '...'
    if (c === '"' || c === "'") {
      const quote = c;
      out.push(c); lastChar = c; i++;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\\\' && i + 1 < n) {
          out.push(ch); out.push(src[i+1]);
          lastChar = src[i+1];
          i += 2;
          continue;
        }
        out.push(ch); lastChar = ch; i++;
        if (ch === quote) break;
      }
      continue;
    }

    // Long string [[ ... ]]
    if (c === '[' && (src[i+1] === '[' || src[i+1] === '=')) {
      let eq = 0;
      let j = i + 1;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        const close = ']' + '='.repeat(eq) + ']';
        const end = src.indexOf(close, j + 1);
        if (end >= 0) {
          // Keep verbatim
          const chunk = src.slice(i, end + close.length);
          for (const ch of chunk) push(ch);
          i = end + close.length;
          continue;
        }
      }
    }

    // Whitespace — collapse
    if (c === ' ' || c === '\\t' || c === '\\n' || c === '\\r') {
      let j = i + 1;
      while (j < n && (src[j] === ' ' || src[j] === '\\t' || src[j] === '\\n' || src[j] === '\\r')) j++;
      // Only emit a space if the next real char needs separation from the last
      if (j < n && needsSpace(lastChar, src[j])) {
        out.push(' ');
        lastChar = ' ';
      }
      i = j;
      continue;
    }

    // Regular character
    push(c);
    i++;
  }

  return out.join('');
}
`;
}

fs.writeFileSync('src/obfuscator.ts', s);
console.log('done');
