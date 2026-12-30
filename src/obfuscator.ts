import { Parser } from './parser.js';
import { Generator } from './generator.js';
import { encryptStringsPass, StringEncryptor } from './encryption/strings.js';
import { encodeNumbersPass } from './encryption/numbers.js';
import { renameLocalsPass } from './renaming/index.js';
import { fieldRenamePass } from './renaming/fields.js';
import { wrapPass, type DecoyStyle } from './wrap/index.js';
import type { Block, Statement, Expression } from './ast.js';
import { compileToBytecode } from './packer/compile.js';
import { encodePayload } from './packer/payload.js';
import { buildPackerRuntime } from './packer/runtime.js';

export interface ObfuscatorOptions {
  renameLocals?: boolean;
  encryptStrings?: boolean;
  encodeNumbers?: boolean;
  minify?: boolean;
  wrap?: boolean;
  decoy?: DecoyStyle;
  seed?: number;
  renameFields?: boolean;
  usePacker?: boolean;
}

export function obfuscate(source: string, opts: ObfuscatorOptions = {}): string {
  const {
    renameLocals = true,
    encryptStrings = true,
    encodeNumbers = true,
    minify = true,
    wrap = true,
    decoy = 'alpha',
    seed,
    renameFields = false,
    usePacker = false,
  } = opts;

  const ast = new Parser(source).parse();

  if (renameLocals) renameLocalsPass(ast, source);
  if (renameFields) fieldRenamePass(ast);

  if (usePacker) {
    // Packer mode: run remaining transforms, compile to bytecode, encode,
    // embed in the LZW decoder + loadstring loader.
    if (encodeNumbers) encodeNumbersPass(ast);
    const gen = new Generator({ minify: true });
    const body = gen.generate(ast);
    const source = `return(function(...)${body}end)(...)`;
    const bytecode = compileToBytecode(source);
    const payload = encodePayload(bytecode);
    const aliases = pickFreshAliases(ast, seed);
    const runtime = buildPackerRuntime({ ...aliases, seed: seed ?? Math.floor(Math.random() * 0x7fffffff) });
    const loader = `return(function(...)${runtime} end)('${payload}')`;
    const __out = wrapPass(loader, { minify, decoy }); return minify ? minifyLua(__out) : __out;
  }

  let key: number[] | null = null;
  if (encryptStrings) {
    const enc = new StringEncryptor(seed);
    enc.encryptBlock(ast);
    key = enc.key;
  }
  if (encodeNumbers) encodeNumbersPass(ast);

  const runtimeName = pickFreshRuntimeName(ast);
  const xorName = pickFreshLocalName(ast, [runtimeName]);
  const keyName = pickFreshLocalName(ast, [runtimeName, xorName]);
  const gen = new Generator({ minify, runtimeName });
  const body = gen.generate(ast);
  const runtime = key ? buildRuntime(key, runtimeName, xorName, keyName) : '';
  const wrapped = `return(function(...)${runtime} ${body}end)(...)`;

  if (!wrap) return minify ? minifyLua(wrapped) : wrapped + '\n';
  const __out = wrapPass(wrapped, { minify, decoy }); return minify ? minifyLua(__out) : __out;
}

// The __D decoder that handles XOR + optional LZW. Pure Lua 5.1 (no bitwise ops).
function buildRuntime(key: number[], runtimeName: string, xorName: string, keyName: string): string {
  const K = '{' + key.join(',') + '}';
  const parts: string[] = [];
  parts.push(`local function ${runtimeName}(s,l)`);
  parts.push(`local ${keyName}=${K}`);
  parts.push(`local function ${xorName}(a,b)local r,p=0,1 while a>0 or b>0 do local x,y=a%2,b%2 if x~=y then r=r+p end a=(a-x)/2 b=(b-y)/2 p=p*2 end return r end`);
  parts.push(`local n,kl=#s,#${keyName} local d={}`);
  parts.push(`for i=1,n do d[i]=string.char(${xorName}(s:byte(i),${keyName}[(i-1)%kl+1]))end`);
  parts.push(`d=table.concat(d)`);
  parts.push(`if l==0 then return d end`);
  parts.push(`local D,N={},256 for i=0,255 do D[i]=string.char(i)end`);
  parts.push(`local o,p={},nil`);
  parts.push(`for i=1,#d,2 do`);
  parts.push(`local c=d:byte(i)*256+d:byte(i+1)`);
  parts.push(`local e if D[c]then e=D[c]elseif p and c==N then e=p..p:sub(1,1)else return"" end`);
  parts.push(`o[#o+1]=e if p then D[N]=p..e:sub(1,1)N=N+1 end p=e`);
  parts.push(`end return table.concat(o)`);
  parts.push(`end`);
  return parts.join(' ');
}

// ─── Runtime name pickers ────────────────────────────────────────

function pickFreshRuntimeName(ast: Block): string {
  const used = new Set<string>();
  collectAllIdents(ast, used);
  const candidates = ['_0','_1','_2','_x','_p','_q','_f','_g','_v','f','q','v','k'];
  for (const c of candidates) if (!used.has(c)) return c;
  for (let i = 0; i < 1000; i++) {
    const c = '_n' + i.toString(36);
    if (!used.has(c)) return c;
  }
  return '_z';
}

function pickFreshLocalName(ast: Block, alsoExclude: string[]): string {
  const used = new Set<string>(alsoExclude);
  collectAllIdents(ast, used);
  const candidates = ['_a','_b','_c','_d','_e','_h','_i','_j','_k','_l',
                      '_m','_n','_o','_r','_s','_t','_u','_w','_y','_z'];
  for (const c of candidates) if (!used.has(c)) return c;
  for (let i = 0; i < 1000; i++) {
    const c = '_l' + i.toString(36);
    if (!used.has(c)) return c;
  }
  return '_q';
}

function collectAllIdents(ast: Block, out: Set<string>): void {
  const walkStmt = (s: Statement): void => {
    switch (s.kind) {
      case 'LocalAssign': s.names.forEach(n => out.add(n)); s.values.forEach(walkExpr); break;
      case 'Assign': s.targets.forEach(walkExpr); s.values.forEach(walkExpr); break;
      case 'CallStmt': walkExpr(s.expr); break;
      case 'If': s.clauses.forEach(c => { walkExpr(c.cond); walkBlock(c.body); }); if (s.elseBody) walkBlock(s.elseBody); break;
      case 'While': walkExpr(s.cond); walkBlock(s.body); break;
      case 'Repeat': walkBlock(s.body); walkExpr(s.cond); break;
      case 'ForNum': out.add(s.varName); walkExpr(s.start); walkExpr(s.end); if (s.step) walkExpr(s.step); walkBlock(s.body); break;
      case 'ForIn': s.names.forEach(n => out.add(n)); s.exprs.forEach(walkExpr); walkBlock(s.body); break;
      case 'FuncDecl': case 'LocalFunc': out.add(s.name); s.params.forEach(p => out.add(p)); walkBlock(s.body); break;
      case 'Return': s.values.forEach(walkExpr); break;
      case 'Do': walkBlock(s.body); break;
      case 'Break': break;
    }
  };
  const walkBlock = (b: Block): void => { for (const s of b.body) walkStmt(s); };
  const walkExpr = (e: Expression): void => {
    switch (e.kind) {
      case 'Ident': out.add(e.name); break;
      case 'Index': walkExpr(e.obj); walkExpr(e.key); break;
      case 'Field': walkExpr(e.obj); break;
      case 'Call': walkExpr(e.func); e.args.forEach(walkExpr); break;
      case 'MethodCall': walkExpr(e.obj); e.args.forEach(walkExpr); break;
      case 'Func': e.params.forEach(p => out.add(p)); walkBlock(e.body); break;
      case 'Table': for (const f of e.fields) { if (f.kind === 'keyed' && f.key) walkExpr(f.key); walkExpr(f.value); } break;
      case 'BinOp': walkExpr(e.left); walkExpr(e.right); break;
      case 'UnOp': walkExpr(e.operand); break;
      case 'Paren': walkExpr(e.expr); break;
    }
  };
  walkBlock(ast);
}


// ─── Packer: alias name picker ──────────────────────────────────

function pickFreshAliases(ast: Block, seed?: number): any {
  const used = new Set<string>();
  collectAllIdents(ast, used);

  // Sequential picker: '_a'..'_z', '_A'..'_Z', then '_aa', '_ab', ...
  // No LCG randomness (whose low bits collapse); deterministic and collision-free.
  const CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const pick = (): string => {
    for (const c of CHARS) {
      const n = '_' + c;
      if (!used.has(n)) { used.add(n); return n; }
    }
    for (const a of CHARS) {
      for (const b of CHARS) {
        const n = '_' + a + b;
        if (!used.has(n)) { used.add(n); return n; }
      }
    }
    // Should never reach — 52 + 2704 = 2756 candidates
    throw new Error('pickFreshAliases: exhausted name pool');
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


// ─── Final-pass Lua minifier ─────────────────────────────────────
// Collapses whitespace in the final output, respecting string literals
// and removing spaces that would merge two tokens.
function minifyLua(src: string): string {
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

    // Long comment --[[ ... ]]
    if (c === '-' && src[i+1] === '-' && src[i+2] === '[') {
      let eq = 0, j = i + 3;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        const close = ']' + '='.repeat(eq) + ']';
        const end = src.indexOf(close, j + 1);
        i = end >= 0 ? end + close.length : n;
        continue;
      }
    }

    // Line comment -- ... \n
    if (c === '-' && src[i+1] === '-') {
      let j = i + 2;
      while (j < n && src[j] !== '\n') j++;
      i = j;
      continue;
    }

    // Short string
    if (c === '"' || c === "'") {
      const quote = c;
      push(c); i++;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\' && i + 1 < n) {
          push(ch); push(src[i+1]);
          i += 2;
          continue;
        }
        push(ch); i++;
        if (ch === quote) break;
      }
      continue;
    }

    // Long string [[ ... ]]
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

    // Whitespace — flag only, don't emit
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      sawWhitespace = true;
      i++;
      continue;
    }

    push(c);
    i++;
  }

  return out.join('');
}
