import type { Block, Statement, Expression } from '../ast.js';

let _rng = 1;
function rand(): number {
  _rng = (_rng * 1103515245 + 12345) & 0x7fffffff;
  return _rng;
}

export function encodeNumbersPass(block: Block, seed?: number): void {
  _rng = (seed ?? Math.floor(Math.random() * 0x7fffffff)) | 0;
  walkBlock(block);
}

function walkBlock(block: Block): void {
  for (const s of block.body) walkStmt(s);
}

function walkStmt(stmt: Statement): void {
  switch (stmt.kind) {
    case 'LocalAssign': stmt.values.forEach(rewrite); break;
    case 'Assign': stmt.targets.forEach(rewrite); stmt.values.forEach(rewrite); break;
    case 'CallStmt': rewrite(stmt.expr); break;
    case 'If':
      stmt.clauses.forEach(c => { rewrite(c.cond); walkBlock(c.body); });
      if (stmt.elseBody) walkBlock(stmt.elseBody);
      break;
    case 'While': rewrite(stmt.cond); walkBlock(stmt.body); break;
    case 'Repeat': walkBlock(stmt.body); rewrite(stmt.cond); break;
    case 'ForNum':
      rewrite(stmt.start); rewrite(stmt.end);
      if (stmt.step) rewrite(stmt.step);
      walkBlock(stmt.body);
      break;
    case 'ForIn': stmt.exprs.forEach(rewrite); walkBlock(stmt.body); break;
    case 'FuncDecl': case 'LocalFunc': walkBlock(stmt.body); break;
    case 'Return': stmt.values.forEach(rewrite); break;
    case 'Do': walkBlock(stmt.body); break;
    case 'Break': break;
  }
}

function rewrite(expr: Expression): void {
  switch (expr.kind) {
    case 'Number': {
      if (!/^[0-9]+$/.test(expr.value)) break;
      const n = Number(expr.value);
      if (!Number.isSafeInteger(n) || n > 0x7fffffff || n === 0) break;
      const a = Math.floor((rand() / 0x7fffffff) * 1_000_000) + n + 1;
      expr.value = `(${a}-${a - n})`;
      break;
    }
    case 'Index': rewrite(expr.obj); rewrite(expr.key); break;
    case 'Field': rewrite(expr.obj); break;
    case 'Call': rewrite(expr.func); expr.args.forEach(rewrite); break;
    case 'MethodCall': rewrite(expr.obj); expr.args.forEach(rewrite); break;
    case 'Func': walkBlock(expr.body); break;
    case 'Table':
      for (const f of expr.fields) {
        if (f.kind === 'keyed' && f.key) rewrite(f.key);
        rewrite(f.value);
      }
      break;
    case 'BinOp': rewrite(expr.left); rewrite(expr.right); break;
    case 'UnOp': rewrite(expr.operand); break;
    case 'Paren': rewrite(expr.expr); break;
  }
}
