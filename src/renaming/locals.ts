import type { Block, Statement, Expression } from '../ast.js';
import { encodeName } from './names.js';

export class LocalRenamer {
  private counter = 0;
  private scopes: Map<string, string>[] = [new Map()];
  private used = new Set<string>();

  setUsed(names: Set<string>): void { this.used = names; }

  private fresh(): string {
    let name = encodeName(this.counter++);
    while (this.used.has(name)) name = encodeName(this.counter++);
    return name;
  }

  private lookup(name: string): string | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const v = this.scopes[i].get(name);
      if (v) return v;
    }
    return undefined;
  }

  private declare(name: string): string {
    const r = this.fresh();
    this.scopes[this.scopes.length - 1].set(name, r);
    return r;
  }

  renameBlock(block: Block): void {
    this.scopes.push(new Map());
    for (const s of block.body) this.renameStmt(s);
    this.scopes.pop();
  }

  private renameStmt(stmt: Statement): void {
    switch (stmt.kind) {
      case 'LocalAssign':
        stmt.values.forEach(v => this.renameExpr(v));
        stmt.names = stmt.names.map(n => this.declare(n));
        break;
      case 'LocalFunc':
        stmt.name = this.declare(stmt.name);
        this.scopes.push(new Map());
        stmt.params = stmt.params.map(p => this.declare(p));
        this.renameBlock(stmt.body);
        this.scopes.pop();
        break;
      case 'FuncDecl': {
        // Rewrite only the leading identifier of the head; keep field/colon parts
        const head = stmt.name.split(/[.:]/)[0];
        const renamed = this.lookup(head);
        if (renamed) stmt.name = renamed + stmt.name.slice(head.length);
        this.scopes.push(new Map());
        stmt.params = stmt.params.map(p => this.declare(p));
        this.renameBlock(stmt.body);
        this.scopes.pop();
        break;
      }
      case 'Assign':
        stmt.targets.forEach(t => this.renameExpr(t));
        stmt.values.forEach(v => this.renameExpr(v));
        break;
      case 'CallStmt': this.renameExpr(stmt.expr); break;
      case 'If':
        for (const c of stmt.clauses) { this.renameExpr(c.cond); this.renameBlock(c.body); }
        if (stmt.elseBody) this.renameBlock(stmt.elseBody);
        break;
      case 'While': this.renameExpr(stmt.cond); this.renameBlock(stmt.body); break;
      case 'Repeat':
        this.scopes.push(new Map());
        for (const s of stmt.body.body) this.renameStmt(s);
        this.renameExpr(stmt.cond);
        this.scopes.pop();
        break;
      case 'ForNum':
        this.renameExpr(stmt.start); this.renameExpr(stmt.end);
        if (stmt.step) this.renameExpr(stmt.step);
        this.scopes.push(new Map());
        stmt.varName = this.declare(stmt.varName);
        this.renameBlock(stmt.body);
        this.scopes.pop();
        break;
      case 'ForIn':
        stmt.exprs.forEach(e => this.renameExpr(e));
        this.scopes.push(new Map());
        stmt.names = stmt.names.map(n => this.declare(n));
        this.renameBlock(stmt.body);
        this.scopes.pop();
        break;
      case 'Return': stmt.values.forEach(v => this.renameExpr(v)); break;
      case 'Do': this.renameBlock(stmt.body); break;
      case 'Break': break;
    }
  }

  private renameExpr(expr: Expression): void {
    switch (expr.kind) {
      case 'Ident': {
        const r = this.lookup(expr.name);
        if (r) expr.name = r;
        break;
      }
      case 'Index': this.renameExpr(expr.obj); this.renameExpr(expr.key); break;
      case 'Field': this.renameExpr(expr.obj); break;
      case 'Call': this.renameExpr(expr.func); expr.args.forEach(a => this.renameExpr(a)); break;
      case 'MethodCall': this.renameExpr(expr.obj); expr.args.forEach(a => this.renameExpr(a)); break;
      case 'Func':
        this.scopes.push(new Map());
        expr.params = expr.params.map(p => this.declare(p));
        this.renameBlock(expr.body);
        this.scopes.pop();
        break;
      case 'Table':
        for (const f of expr.fields) {
          if (f.kind === 'keyed' && f.key) this.renameExpr(f.key);
          this.renameExpr(f.value);
        }
        break;
      case 'BinOp': this.renameExpr(expr.left); this.renameExpr(expr.right); break;
      case 'UnOp': this.renameExpr(expr.operand); break;
      case 'Paren': this.renameExpr(expr.expr); break;
    }
  }
}

export function renameLocalsPass(ast: Block, _source: string): void {
  const r = new LocalRenamer();
  r.setUsed(collectIdents(ast));
  r.renameBlock(ast);
}

/** Every identifier that appears anywhere in the AST (locals, globals, params, fields' roots). */
function collectIdents(ast: Block): Set<string> {
  const out = new Set<string>();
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
      case 'FuncDecl': out.add(s.name.split(/[.:]/)[0]); s.params.forEach(p => out.add(p)); walkBlock(s.body); break;
      case 'LocalFunc': out.add(s.name); s.params.forEach(p => out.add(p)); walkBlock(s.body); break;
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
  return out;
}
