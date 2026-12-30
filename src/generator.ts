import type { Block, Statement, Expression, TableField } from './ast.js';

export interface GenOptions {
  minify?: boolean;
  identifierMap?: Map<string, string>;
  runtimeName?: string;
}

const IDENT_CHAR = /[A-Za-z0-9_]/;

export class Generator {
  private opts: GenOptions;
  private out = '';
  private indent = 0;
  private lastChar = '';

  constructor(opts: GenOptions = {}) { this.opts = opts; }

  private get min(): boolean { return this.opts.minify !== false; }

  private emit(s: string): void {
    if (!s) return;
    if (this.needsSpace(this.lastChar, s[0])) this.out += ' ';
    this.out += s;
    this.lastChar = s[s.length - 1];
  }

  private needsSpace(prev: string, next: string): boolean {
    if (!prev || !next) return false;
    if (IDENT_CHAR.test(prev) && IDENT_CHAR.test(next)) return true;
    if (prev === '.' && next === '.') return true;
    if (prev === '-' && next === '-') return true;
    if (prev === '[' && (next === '[' || next === '=')) return true;
    if (prev === '=' && next === ']') return true;
    if (prev === '/' && next === '/') return true;
    if (/[0-9]/.test(prev) && next === '.') return true;
    return false;
  }

  private nl(): string { return this.min ? '' : '\n'; }
  private ind(): string { return this.min ? '' : '  '.repeat(this.indent); }

  generate(block: Block): string {
    this.out = '';
    this.lastChar = '';
    this.genBlock(block);
    return this.out;
  }

  private genBlock(block: Block): void {
    for (const stmt of block.body) {
      if (!this.min) this.emit(this.ind());
      this.genStmt(stmt);
      if (!this.min) this.emit('\n');
    }
  }

  private genStmt(stmt: Statement): void {
    switch (stmt.kind) {
      case 'LocalAssign': {
        this.emit('local'); this.emit(' ');
        this.emit(stmt.names.join(','));
        if (stmt.values.length) {
          this.emit('=');
          this.emit(stmt.values.map(v => this.genExpr(v)).join(','));
        }
        break;
      }
      case 'Assign': {
        this.emit(stmt.targets.map(t => this.genExpr(t)).join(','));
        this.emit('=');
        this.emit(stmt.values.map(v => this.genExpr(v)).join(','));
        break;
      }
      case 'CallStmt': this.emit(this.genExpr(stmt.expr)); break;
      case 'If': {
        stmt.clauses.forEach((c, i) => {
          if (i === 0) this.emit('if');
          else this.emit('elseif');
          this.emit(' '); this.emit(this.genExpr(c.cond)); this.emit(' then');
          if (!this.min) this.emit('\n');
          this.indent++; this.genBlock(c.body); this.indent--;
        });
        if (stmt.elseBody) {
          if (!this.min) this.emit(this.ind());
          this.emit('else');
          if (!this.min) this.emit('\n');
          this.indent++; this.genBlock(stmt.elseBody); this.indent--;
        }
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
      case 'While': {
        this.emit('while'); this.emit(' '); this.emit(this.genExpr(stmt.cond)); this.emit(' do');
        if (!this.min) this.emit('\n');
        this.indent++; this.genBlock(stmt.body); this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
      case 'Repeat': {
        this.emit('repeat');
        if (!this.min) this.emit('\n');
        this.indent++; this.genBlock(stmt.body); this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('until'); this.emit(' '); this.emit(this.genExpr(stmt.cond));
        break;
      }
      case 'ForNum': {
        this.emit('for'); this.emit(' '); this.emit(stmt.varName); this.emit('=');
        this.emit(this.genExpr(stmt.start)); this.emit(',');
        this.emit(this.genExpr(stmt.end));
        if (stmt.step) { this.emit(','); this.emit(this.genExpr(stmt.step)); }
        this.emit(' do');
        if (!this.min) this.emit('\n');
        this.indent++; this.genBlock(stmt.body); this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
      case 'ForIn': {
        this.emit('for'); this.emit(' ');
        this.emit(stmt.names.join(','));
        this.emit(' in'); this.emit(' ');
        this.emit(stmt.exprs.map(e => this.genExpr(e)).join(','));
        this.emit(' do');
        if (!this.min) this.emit('\n');
        this.indent++; this.genBlock(stmt.body); this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
      case 'FuncDecl': {
        this.emit('function'); this.emit(' ');
        this.emit(stmt.name);
        this.emit('('); this.emit(this.genParams(stmt.params, stmt.isVararg)); this.emit(')');
        if (!this.min) this.emit('\n');
        this.indent++; this.genBlock(stmt.body); this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
      case 'LocalFunc': {
        this.emit('local'); this.emit(' '); this.emit('function'); this.emit(' ');
        this.emit(stmt.name);
        this.emit('('); this.emit(this.genParams(stmt.params, stmt.isVararg)); this.emit(')');
        if (!this.min) this.emit('\n');
        this.indent++; this.genBlock(stmt.body); this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
      case 'Return': {
        this.emit('return');
        if (stmt.values.length) {
          this.emit(' ');
          this.emit(stmt.values.map(v => this.genExpr(v)).join(','));
        }
        break;
      }
      case 'Break': this.emit('break'); break;
      case 'Do': {
        this.emit('do');
        if (!this.min) this.emit('\n');
        this.indent++; this.genBlock(stmt.body); this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
    }
  }

  private genParams(params: string[], isVararg: boolean): string {
    const all = [...params];
    if (isVararg) all.push('...');
    return all.join(',');
  }

  private genExpr(expr: Expression): string {
    const saved = { out: this.out, lastChar: this.lastChar };
    this.out = ''; this.lastChar = '';
    this.genExprEmit(expr);
    const result = this.out;
    this.out = saved.out;
    this.lastChar = saved.lastChar;
    return result;
  }

  private genExprEmit(expr: Expression): void {
    switch (expr.kind) {
      case 'Nil': this.emit('nil'); break;
      case 'True': this.emit('true'); break;
      case 'False': this.emit('false'); break;
      case 'Number': this.emit(expr.value); break;
      case 'String': {
        if (expr.encrypted) {
          this.emit((this.opts.runtimeName ?? '__D') + '("');
          this.emit(expr.encrypted.value);
          this.emit('",');
          this.emit(expr.encrypted.isLZW ? '1' : '0');
          this.emit(')');
        } else {
          this.emit(this.genString(expr.value, expr.raw));
        }
        break;
      }
      case 'Vararg': this.emit('...'); break;
      case 'Ident': this.emit(this.opts.identifierMap?.get(expr.name) ?? expr.name); break;
      case 'Index':
        this.genExprEmit(expr.obj);
        this.emit('[');
        this.genExprEmit(expr.key);
        this.emit(']');
        break;
      case 'Field':
        this.genExprEmit(expr.obj);
        this.emit('.');
        this.emit(expr.name);
        break;
      case 'Call': {
        this.genExprEmit(expr.func);
        this.emit('(');
        expr.args.forEach((a, i) => {
          if (i > 0) this.emit(',');
          this.genExprEmit(a);
        });
        this.emit(')');
        break;
      }
      case 'MethodCall': {
        this.genExprEmit(expr.obj);
        this.emit(':');
        this.emit(expr.name);
        this.emit('(');
        expr.args.forEach((a, i) => {
          if (i > 0) this.emit(',');
          this.genExprEmit(a);
        });
        this.emit(')');
        break;
      }
      case 'Func': {
        this.emit('function');
        this.emit('('); this.emit(this.genParams(expr.params, expr.isVararg)); this.emit(')');
        if (!this.min) this.emit('\n');
        this.indent++;
        this.genBlock(expr.body);
        this.indent--;
        if (!this.min) this.emit(this.ind());
        this.emit('end');
        break;
      }
      case 'Table': {
        this.emit('{');
        expr.fields.forEach((f, i) => {
          if (i > 0) this.emit(',');
          this.genFieldEmit(f);
        });
        this.emit('}');
        break;
      }
      case 'BinOp': {
        this.genExprEmit(expr.left);
        this.emit(expr.op);
        this.genExprEmit(expr.right);
        break;
      }
      case 'UnOp': {
        this.emit(expr.op);
        if (expr.op === 'not') this.emit(' ');
        this.genExprEmit(expr.operand);
        break;
      }
      case 'Paren': {
        this.emit('(');
        this.genExprEmit(expr.expr);
        this.emit(')');
        break;
      }
    }
  }

  private genFieldEmit(f: TableField): void {
    if (f.kind === 'array') this.genExprEmit(f.value);
    else if (f.kind === 'named') {
      this.emit(f.name!);
      this.emit('=');
      this.genExprEmit(f.value);
    } else {
      this.emit('[');
      this.genExprEmit(f.key!);
      this.emit(']');
      this.emit('=');
      this.genExprEmit(f.value);
    }
  }

  private genString(value: string, raw = false): string {
    let out = '"';
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      if (ch === '\\') {
        if (raw) { out += '\\\\'; continue; }
        if (value[i + 1] === '\n') { out += '\\n'; i++; continue; }
        out += ch;
        if (i + 1 < value.length) out += value[++i];
      } else if (ch === '"') out += '\\"';
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else if (ch === '\0') out += '\\0';
      else out += ch;
    }
    return out + '"';
  }
}
