import type { Block, Statement, Expression } from '../ast.js';
import { lzwEncode } from './lzw.js';
import { xorBytes, payloadToString } from './xor.js';

const LZW_THRESHOLD = 128;

export class StringEncryptor {
  key: number[];
  constructor(seed?: number) {
    const s = seed ?? Math.floor(Math.random() * 0x7fffffff);
    this.key = [];
    let x = s;
    for (let i = 0; i < 16; i++) {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      this.key.push((x >> 16) & 0xff);
    }
  }

  encryptBlock(block: Block): void {
    walkBlock(block, (e) => {
      if (e.kind !== 'String') return;
      const raw = luaStringToBytes(e.value, e.raw);
      const isLZW = raw.length >= LZW_THRESHOLD;
      const payload = isLZW
        ? xorBytes(serializeCodes(lzwEncode(raw)), this.key)
        : xorBytes(raw, this.key);
      e.encrypted = { isLZW, value: payloadToString(payload) };
    });
  }
}

export function encryptStringsPass(ast: Block, seed?: number): void {
  new StringEncryptor(seed).encryptBlock(ast);
}

function walkBlock(block: Block, visit: (e: Expression) => void): void {
  for (const s of block.body) walkStmt(s, visit);
}

function walkStmt(stmt: Statement, visit: (e: Expression) => void): void {
  switch (stmt.kind) {
    case 'LocalAssign': stmt.values.forEach(v => walkExpr(v, visit)); break;
    case 'Assign':
      stmt.targets.forEach(v => walkExpr(v, visit));
      stmt.values.forEach(v => walkExpr(v, visit));
      break;
    case 'CallStmt': walkExpr(stmt.expr, visit); break;
    case 'If':
      stmt.clauses.forEach(c => { walkExpr(c.cond, visit); walkBlock(c.body, visit); });
      if (stmt.elseBody) walkBlock(stmt.elseBody, visit);
      break;
    case 'While': walkExpr(stmt.cond, visit); walkBlock(stmt.body, visit); break;
    case 'Repeat': walkBlock(stmt.body, visit); walkExpr(stmt.cond, visit); break;
    case 'ForNum':
      walkExpr(stmt.start, visit); walkExpr(stmt.end, visit);
      if (stmt.step) walkExpr(stmt.step, visit);
      walkBlock(stmt.body, visit);
      break;
    case 'ForIn': stmt.exprs.forEach(v => walkExpr(v, visit)); walkBlock(stmt.body, visit); break;
    case 'FuncDecl': case 'LocalFunc': walkBlock(stmt.body, visit); break;
    case 'Return': stmt.values.forEach(v => walkExpr(v, visit)); break;
    case 'Do': walkBlock(stmt.body, visit); break;
    case 'Break': break;
  }
}

function walkExpr(expr: Expression, visit: (e: Expression) => void): void {
  visit(expr);
  switch (expr.kind) {
    case 'Index': walkExpr(expr.obj, visit); walkExpr(expr.key, visit); break;
    case 'Field': walkExpr(expr.obj, visit); break;
    case 'Call': walkExpr(expr.func, visit); expr.args.forEach(a => walkExpr(a, visit)); break;
    case 'MethodCall': walkExpr(expr.obj, visit); expr.args.forEach(a => walkExpr(a, visit)); break;
    case 'Func': walkBlock(expr.body, visit); break;
    case 'Table':
      for (const f of expr.fields) {
        if (f.kind === 'keyed' && f.key) walkExpr(f.key, visit);
        walkExpr(f.value, visit);
      }
      break;
    case 'BinOp': walkExpr(expr.left, visit); walkExpr(expr.right, visit); break;
    case 'UnOp': walkExpr(expr.operand, visit); break;
    case 'Paren': walkExpr(expr.expr, visit); break;
  }
}

function luaStringToBytes(s: string, raw = false): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (!raw && ch === '\\') {
      const next = s[i + 1];
      if (next === undefined) { out.push(92); i++; continue; }
      const esc: Record<string, number> = {
        'n': 10, 'r': 13, 't': 9, 'a': 7, 'b': 8, 'f': 12,
        'v': 11, '\\': 92, '"': 34, "'": 39,
      };
      if (esc[next] !== undefined) { out.push(esc[next]); i += 2; continue; }
      if (next === '\n') { out.push(10); i += 2; continue; }
      if (/[0-9]/.test(next)) {
        let num = '', j = i + 1;
        while (j < s.length && j < i + 4 && /[0-9]/.test(s[j])) num += s[j++];
        out.push(parseInt(num, 10) & 0xff);
        i = j; continue;
      }
      out.push(next.charCodeAt(0));
      i += 2; continue;
    }
    const cp = s.codePointAt(i)!;
    if (cp < 128) out.push(cp);
    else for (const b of new TextEncoder().encode(String.fromCodePoint(cp))) out.push(b);
    i += cp > 0xffff ? 2 : 1;
  }
  return out;
}

function serializeCodes(codes: number[]): number[] {
  const bytes: number[] = [];
  for (const c of codes) bytes.push((c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff);
  return bytes;
}
