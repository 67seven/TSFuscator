import type { Block, Statement, Expression } from '../ast.js';
import { encodeName } from './names.js';

export class LocalRenamer {
  private counter = 0;
  private scopes: Map<string, string>[] = [new Map()];
  private renamable = new Set<string>();

  collectAssignedNames(block: Block): void {
    const walk = (b: Block) => {
      for (const s of b.body) {
        if (s.kind === 'Assign') {
          for (const t of s.targets) if (t.kind === 'Ident') this.renamable.add(t.name);
        }
        if (s.kind === 'If') {
          s.clauses.forEach(c => walk(c.body));
          if (s.elseBody) walk(s.elseBody);
        } else if (s.kind === 'While' || s.kind === 'Repeat' || s.kind === 'Do') {
          walk(s.body);
        } else if (s.kind === 'ForNum' || s.kind === 'ForIn' ||
                   s.kind === 'FuncDecl' || s.kind === 'LocalFunc') {
          walk(s.body);
        }
      }
    };
    walk(block);
  }

  private fresh(): string { return encodeName(this.counter++); }

  private lookup(name: string): string | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const v = this.scopes[i].get(name);
      if (v) return v;
    }
    return undefined;
  }

  private declare(name: string): string {
    if (this.renamable.has(name)) {
      this.scopes[this.scopes.length - 1].set(name, name);
      return name;
    }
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
  r.collectAssignedNames(ast);
  r.renameBlock(ast);
}
