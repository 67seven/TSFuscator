import type { Block, Statement, Expression } from '../ast.js';

/**
 * Field-name obfuscation.
 *
 * Renames table field names (`obj.foo`, `obj:foo()`, `obj.foo = ...`,
 * `function obj.foo()`, `{ foo = ... }`) IF the field is:
 *   - defined somewhere in the same file
 *   - never accessed through `obj["foo"]` or a dynamic key
 *   - accessed statically at least once
 *
 * Conservative: any field that could be reached dynamically is left alone.
 */
const GLOBAL_TABLES = new Set([
  '_G', 'string', 'table', 'math', 'io', 'os', 'coroutine', 'debug', 'package', 'arg', 'bit', 'utf8',
]);

/** Root identifier of a field chain: `a.b.c` -> `a`, `t[1].b` -> `t`. */
function rootName(e: Expression): string | null {
  let cur: Expression = e;
  while (cur.kind === 'Field' || cur.kind === 'Index') cur = cur.obj;
  return cur.kind === 'Ident' ? cur.name : null;
}

export class FieldRenamer {
  private candidates: Map<string, string> = new Map();
  private counter = 0;
  private reserved = new Set<string>();

  renameBlock(block: Block): void {
    const { defined, dynamicAccess, staticAccess } = scanFields(block);

    this.reserved = new Set([...defined, ...dynamicAccess, ...staticAccess]);
    for (const name of defined) {
      if (name.startsWith('__')) continue;              // metatable keys (__index, __tostring, ...)
      if (dynamicAccess.has(name)) continue;             // reached through t["name"] / globals
      if (!staticAccess.has(name)) continue;             // never read statically
      this.candidates.set(name, this.freshName());
    }

    rewriteBlock(block, this.candidates);
  }

  private freshName(): string {
    const used = new Set(this.candidates.values());
    for (const n of this.reserved) used.add(n);
    const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let i = 0; i < 1000; i++) {
      const c = letters[i % 52] + (i >= 52 ? Math.floor(i / 52).toString(36) : '');
      if (!used.has(c)) return c;
    }
    return '_' + this.counter++;
  }
}

function scanFields(block: Block): {
  defined: Set<string>;
  dynamicAccess: Set<string>;
  staticAccess: Set<string>;
} {
  const defined = new Set<string>();
  const dynamicAccess = new Set<string>();
  const staticAccess = new Set<string>();

  const walkStmt = (s: Statement): void => {
    switch (s.kind) {
      case 'LocalAssign': s.values.forEach(walkExpr); break;
      case 'Assign':
        for (const t of s.targets) {
          if (t.kind === 'Field') {
            defined.add(t.name);
            const rn = rootName(t);
            if (rn && GLOBAL_TABLES.has(rn)) dynamicAccess.add(t.name);
            walkExpr(t.obj);
          } else if (t.kind === 'Index') {
            if (t.key.kind === 'String') dynamicAccess.add(t.key.value);
            walkExpr(t.obj);
            walkExpr(t.key);
          } else walkExpr(t);
        }
        s.values.forEach(walkExpr);
        break;
      case 'CallStmt': walkExpr(s.expr); break;
      case 'If':
        s.clauses.forEach(c => { walkExpr(c.cond); walkBlock(c.body); });
        if (s.elseBody) walkBlock(s.elseBody);
        break;
      case 'While': walkExpr(s.cond); walkBlock(s.body); break;
      case 'Repeat': walkBlock(s.body); walkExpr(s.cond); break;
      case 'ForNum':
        walkExpr(s.start); walkExpr(s.end);
        if (s.step) walkExpr(s.step);
        walkBlock(s.body);
        break;
      case 'ForIn': s.exprs.forEach(walkExpr); walkBlock(s.body); break;
      case 'FuncDecl': {
        const parts = s.name.split(/[.:]/);
        if (parts.length > 1) {
          defined.add(parts[parts.length - 1]);
          if (GLOBAL_TABLES.has(parts[0])) dynamicAccess.add(parts[parts.length - 1]);
        }
        walkBlock(s.body);
        break;
      }
      case 'LocalFunc': walkBlock(s.body); break;
      case 'Return': s.values.forEach(walkExpr); break;
      case 'Do': walkBlock(s.body); break;
      case 'Break': break;
    }
  };

  const walkBlock = (b: Block): void => { for (const s of b.body) walkStmt(s); };

  const walkExpr = (e: Expression): void => {
    switch (e.kind) {
      case 'Field': {
        staticAccess.add(e.name);
        const rn = rootName(e);
        if (rn && GLOBAL_TABLES.has(rn)) dynamicAccess.add(e.name);
        walkExpr(e.obj);
        break;
      }
      case 'MethodCall':
        staticAccess.add(e.name);
        walkExpr(e.obj);
        e.args.forEach(walkExpr);
        break;
      case 'Index':
        if (e.key.kind === 'String') dynamicAccess.add(e.key.value);
        walkExpr(e.obj);
        walkExpr(e.key);
        break;
      case 'Call': walkExpr(e.func); e.args.forEach(walkExpr); break;
      case 'Func': walkBlock(e.body); break;
      case 'Table':
        for (const f of e.fields) {
          if (f.kind === 'named') defined.add(f.name!);
          else if (f.kind === 'keyed' && f.key?.kind === 'String') {
            dynamicAccess.add(f.key.value);
          }
          if (f.kind === 'keyed' && f.key) walkExpr(f.key);
          walkExpr(f.value);
        }
        break;
      case 'BinOp': walkExpr(e.left); walkExpr(e.right); break;
      case 'UnOp': walkExpr(e.operand); break;
      case 'Paren': walkExpr(e.expr); break;
    }
  };

  walkBlock(block);
  return { defined, dynamicAccess, staticAccess };
}

function rewriteBlock(block: Block, map: Map<string, string>): void {
  if (map.size === 0) return;
  const rename = (name: string): string => map.get(name) ?? name;

  const walkStmt = (s: Statement): void => {
    switch (s.kind) {
      case 'LocalAssign': s.values.forEach(walkExpr); break;
      case 'Assign':
        for (const t of s.targets) {
          if (t.kind === 'Field') {
            t.name = rename(t.name);
            walkExpr(t.obj);
          } else if (t.kind === 'Index') {
            walkExpr(t.obj); walkExpr(t.key);
          } else walkExpr(t);
        }
        s.values.forEach(walkExpr);
        break;
      case 'CallStmt': walkExpr(s.expr); break;
      case 'If':
        s.clauses.forEach(c => { walkExpr(c.cond); walkBlock(c.body); });
        if (s.elseBody) walkBlock(s.elseBody);
        break;
      case 'While': walkExpr(s.cond); walkBlock(s.body); break;
      case 'Repeat': walkBlock(s.body); walkExpr(s.cond); break;
      case 'ForNum':
        walkExpr(s.start); walkExpr(s.end);
        if (s.step) walkExpr(s.step);
        walkBlock(s.body);
        break;
      case 'ForIn': s.exprs.forEach(walkExpr); walkBlock(s.body); break;
      case 'FuncDecl': {
        const lastDot = Math.max(s.name.lastIndexOf('.'), s.name.lastIndexOf(':'));
        if (lastDot >= 0) {
          const prefix = s.name.slice(0, lastDot + 1);
          const tail = s.name.slice(lastDot + 1);
          s.name = prefix + rename(tail);
        }
        walkBlock(s.body);
        break;
      }
      case 'LocalFunc': walkBlock(s.body); break;
      case 'Return': s.values.forEach(walkExpr); break;
      case 'Do': walkBlock(s.body); break;
      case 'Break': break;
    }
  };

  const walkBlock = (b: Block): void => { for (const s of b.body) walkStmt(s); };

  const walkExpr = (e: Expression): void => {
    switch (e.kind) {
      case 'Field': e.name = rename(e.name); walkExpr(e.obj); break;
      case 'MethodCall': e.name = rename(e.name); walkExpr(e.obj); e.args.forEach(walkExpr); break;
      case 'Index': walkExpr(e.obj); walkExpr(e.key); break;
      case 'Call': walkExpr(e.func); e.args.forEach(walkExpr); break;
      case 'Func': walkBlock(e.body); break;
      case 'Table':
        for (const f of e.fields) {
          if (f.kind === 'named' && f.name) f.name = rename(f.name);
          if (f.kind === 'keyed' && f.key) walkExpr(f.key);
          walkExpr(f.value);
        }
        break;
      case 'BinOp': walkExpr(e.left); walkExpr(e.right); break;
      case 'UnOp': walkExpr(e.operand); break;
      case 'Paren': walkExpr(e.expr); break;
    }
  };

  walkBlock(block);
}

export function fieldRenamePass(ast: Block): void {
  new FieldRenamer().renameBlock(ast);
}
