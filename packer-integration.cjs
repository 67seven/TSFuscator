const fs = require('fs');
let s = fs.readFileSync('src/obfuscator.ts', 'utf8');

// Add imports
if (!s.includes('from \'./packer/compile.js\'')) {
  s = s.replace(
    "import type { Block, Statement, Expression } from './ast.js';",
    `import type { Block, Statement, Expression } from './ast.js';
import { compileToBytecode } from './packer/compile.js';
import { encodePayload } from './packer/payload.js';
import { buildPackerRuntime } from './packer/runtime.js';`
  );
}

// Add option
if (!s.includes('usePacker?: boolean')) {
  s = s.replace(
    '  renameFields?: boolean;',
    '  renameFields?: boolean;\n  usePacker?: boolean;'
  );
  s = s.replace(
    '    renameFields = false,',
    '    renameFields = false,\n    usePacker = false,'
  );
}

// Add packer path in obfuscate() — this replaces the wrapper step
// Insert before `let key: number[] | null = null;`
if (!s.includes('if (usePacker) {')) {
  s = s.replace(
    '  let key: number[] | null = null;',
    `  if (usePacker) {
    // Packer mode: run remaining transforms, compile to bytecode, encode,
    // embed in the LZW decoder + loadstring loader.
    if (encodeNumbers) encodeNumbersPass(ast);
    const gen = new Generator({ minify: true });
    const body = gen.generate(ast);
    const source = \`return(function(...)\${body}end)(...)\`;
    const bytecode = compileToBytecode(source);
    const payload = encodePayload(bytecode);
    const aliases = pickFreshAliases(ast, seed);
    const runtime = buildPackerRuntime({ ...aliases, seed: seed ?? Math.floor(Math.random() * 0x7fffffff) });
    const loader = \`return(function(...)\${runtime}end)('\${payload}') end\`;
    return wrapPass(loader, { minify, decoy });
  }

  let key: number[] | null = null;`
  );
}

// Add helper for picking fresh alias names (append at end of file)
if (!s.includes('function pickFreshAliases')) {
  s += `

// ─── Packer: alias name picker ──────────────────────────────────

function pickFreshAliases(ast: Block, seed?: number): any {
  const used = new Set<string>();
  collectAllIdents(ast, used);
  let x = seed ?? Math.floor(Math.random() * 0x7fffffff);
  const rand = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x; };
  const pick = (): string => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let i = 0; i < 1000; i++) {
      const c = '_' + chars[rand() % 52];
      if (!used.has(c)) { used.add(c); return c; }
    }
    return '_z' + rand();
  };
  return {
    aliases: {
      byte: pick(), char: pick(), sub: pick(), concat: pick(), insert: pick(),
      ldexp: pick(), getfenv: pick(), setmeta: pick(), select: pick(),
      unpack: pick(), tonumber: pick(), loadstr: pick(), type: pick(), table: pick(),
    },
    decoderName: pick(),
    readerName: pick(),
  };
}
`;
}

fs.writeFileSync('src/obfuscator.ts', s);
console.log('patched obfuscator');
