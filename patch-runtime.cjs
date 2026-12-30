const fs = require('fs');

// --- 1. Generator: runtime name configurable ---
let gen = fs.readFileSync('src/generator.ts', 'utf8');
if (!gen.includes('runtimeName?: string;')) {
  gen = gen.replace(
    "export interface GenOptions {\n  minify?: boolean;\n  identifierMap?: Map<string, string>;\n}",
    `export interface GenOptions {
  minify?: boolean;
  identifierMap?: Map<string, string>;
  runtimeName?: string;
}`
  );
}
if (!gen.includes("runtimeName ?? '__D'")) {
  gen = gen.replace(
    `this.emit('__D("');`,
    `this.emit((this.opts.runtimeName ?? '__D') + '("');`
  );
}
fs.writeFileSync('src/generator.ts', gen);

// --- 2. Obfuscator ---
let obf = fs.readFileSync('src/obfuscator.ts', 'utf8');

if (!obf.includes('Block, Statement, Expression')) {
  obf = obf.replace(
    "import { wrapPass, type DecoyStyle } from './wrap/index.js';",
    `import { wrapPass, type DecoyStyle } from './wrap/index.js';
import type { Block, Statement, Expression } from './ast.js';`
  );
}

obf = obf.replace(
  'function buildRuntime(key: number[]): string {',
  'function buildRuntime(key: number[], runtimeName: string, xorName: string, keyName: string): string {'
);
obf = obf.replace('local function __D(s,l)', 'local function ${runtimeName}(s,l)');
obf = obf.replace('local function bx(a,b)', 'local function ${xorName}(a,b)');
obf = obf.replace('local K=${K}', 'local ${keyName}=${K}');
obf = obf.replace('local n,kl=#s,#K', 'local n,kl=#s,#${keyName}');
obf = obf.replace('bx(s:byte(i),K[(i-1)%kl+1])', '${xorName}(s:byte(i),${keyName}[(i-1)%kl+1])');

obf = obf.replace(
  '  const gen = new Generator({ minify });',
  `  const runtimeName = pickFreshRuntimeName(ast);
  const xorName = pickFreshLocalName(ast, [runtimeName]);
  const keyName = pickFreshLocalName(ast, [runtimeName, xorName]);
  const gen = new Generator({ minify, runtimeName });`
);
obf = obf.replace(
  `  const runtime = key ? buildRuntime(key) : '';`,
  `  const runtime = key ? buildRuntime(key, runtimeName, xorName, keyName) : '';`
);

if (!obf.includes('pickFreshRuntimeName')) {
  obf += `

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
`;
}

fs.writeFileSync('src/obfuscator.ts', obf);
console.log('patched');
