import { pickDecoy, type DecoyStyle } from './decoy.js';

export interface WrapOptions {
  minify: boolean;
  decoy: DecoyStyle;
}

/**
 * Wrap the obfuscated body in:
 *   do return(function(...)do local <decoy> end <body>end)(...) end
 *
 * The decoy `local` list is scoped with its own `do ... end` so the locals
 * die immediately — user code inside the wrapper never sees them.
 * A trailing comment repeats the list for the visual effect after the wrapper.
 */
export function wrapPass(body: string, opts: WrapOptions): string {
  const decoy = pickDecoy(opts.decoy);

  // Strip any `return ` prefix from caller-supplied `return(function(...)...end)(...)`
  let inner = body.trim();
  if (inner.startsWith('return')) inner = inner.slice(6).trim();

  // Inner decoy: do local b,c,...,z end  — in-scope only for that block
  const innerDecoy = decoy
    ? (opts.minify ? `do local ${decoy} end ` : `do local ${decoy} end\n`)
    : '';

  // Reconstruct wrapper with decoy injected right after `function(...)`
  // `inner` looks like: `(function(...)<body>end)(...)`
  const m = inner.match(/^\(\s*function\s*\(\.\.\.\)([\s\S]*?)\s*end\s*\)\s*\(([\s\S]*?)\)$/);
  if (!m) {
    // Fallback: no recognizable wrapper pattern — emit as-is (no decoy: it must
    // live inside the function body, and we can't find that body here).
    if (opts.minify) {
      return `do return(${inner}) end`;
    }
    return `do return(\n${inner}\n) end\n`;
  }

  const bodyInner = m[1];
  const argExpr = m[2] || '...';

  if (opts.minify) {
    return `do return(function(...)${innerDecoy}${bodyInner} end)(${argExpr}) end`;
  }
  return [
    `do return (function(...)`,
    innerDecoy.trimEnd(),
    bodyInner.trim(),
    ` end)(${argExpr}) end`,
  ].filter(s => s !== '').join('\n') + '\n';
}
