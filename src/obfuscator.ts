import { Parser } from './parser.js';
import { Generator } from './generator.js';
import { encryptStringsPass, StringEncryptor } from './encryption/strings.js';
import { encodeNumbersPass } from './encryption/numbers.js';
import { renameLocalsPass } from './renaming/index.js';
import { wrapPass, type DecoyStyle } from './wrap/index.js';
import type { Block, Statement, Expression } from './ast.js';

export interface ObfuscatorOptions {
  renameLocals?: boolean;
  encryptStrings?: boolean;
  encodeNumbers?: boolean;
  minify?: boolean;
  wrap?: boolean;
  decoy?: DecoyStyle;
  seed?: number;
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
  } = opts;

  const ast = new Parser(source).parse();

  if (renameLocals) renameLocalsPass(ast, source);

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

  if (!wrap) return minify ? wrapped : wrapped + '\n';
  return wrapPass(wrapped, { minify, decoy });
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
