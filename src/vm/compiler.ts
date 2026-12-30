import type { Block, Statement, Expression } from '../ast.js';
import { Op } from '../opcodes/op.js';
import type { Chunk, Constant } from '../opcodes/chunk.js';
import { makeChunk } from '../opcodes/chunk.js';

interface Local { name: string; reg: number }
interface Upval { name: string; instack: boolean; index: number }

export class Compiler {
  private chunk: Chunk;
  private locals: Local[] = [];
  private upvals: Upval[] = [];
  private parent: Compiler | null;
  private freeReg = 1;
  private maxReg = 1;

  constructor(parent: Compiler | null = null, numParams = 0, isVararg = false) {
    this.parent = parent;
    this.chunk = makeChunk({ numParams, isVararg });
  }

  compile(ast: Block): Chunk {
    this.compileBlock(ast);
    this.emit(Op.RETURN, 0, 1, 0);
    this.chunk.maxStack = this.maxReg + 2;
    this.chunk.upvals = this.upvals.map(u => ({ instack: u.instack, index: u.index }));
    return this.chunk;
  }

  private allocReg(): number {
    const r = this.freeReg++;
    if (this.freeReg > this.maxReg) this.maxReg = this.freeReg;
    return r;
  }

  private freeRegs(n: number): void { this.freeReg -= n; }

  private addConst(k: Constant): number {
    for (let i = 0; i < this.chunk.constants.length; i++) {
      const c = this.chunk.constants[i];
      if (c.kind === k.kind &&
          (c.kind !== 'number' || (c as any).value === (k as any).value) &&
          (c.kind !== 'string' || (c as any).value === (k as any).value) &&
          (c.kind !== 'bool' || (c as any).value === (k as any).value)) return i;
    }
    this.chunk.constants.push(k);
    return this.chunk.constants.length;
  }

  private emit(op: Op, a = 0, b = 0, c = 0, bx?: number): number {
    const idx = this.chunk.code.length;
    this.chunk.code.push({ op, a, b, c, bx });
    return idx;
  }

  private pc(): number { return this.chunk.code.length; }

  private patchJmp(jmpIndex: number): void {
    const target = this.pc();
    this.chunk.code[jmpIndex].bx = target - jmpIndex - 1;
  }

  private jmpPlaceholder(): number {
    return this.emit(Op.JMP, 0, 0, 0, 0);
  }

  private resolve(name: string): { kind: 'local'; reg: number }
    | { kind: 'upval'; idx: number }
    | { kind: 'global' } {
    for (let i = this.locals.length - 1; i >= 0; i--) {
      if (this.locals[i].name === name) return { kind: 'local', reg: this.locals[i].reg };
    }
    for (let i = 0; i < this.upvals.length; i++) {
      if (this.upvals[i].name === name) return { kind: 'upval', idx: i };
    }
    if (this.parent) {
      const p = this.parent.resolve(name);
      if (p.kind === 'local') {
        this.upvals.push({ name, instack: true, index: p.reg });
        return { kind: 'upval', idx: this.upvals.length - 1 };
      }
      if (p.kind === 'upval') {
        this.upvals.push({ name, instack: false, index: p.idx });
        return { kind: 'upval', idx: this.upvals.length - 1 };
      }
    }
    return { kind: 'global' };
  }

  private loadVar(name: string, dest: number): void {
    const r = this.resolve(name);
    if (r.kind === 'local') {
      if (r.reg !== dest) this.emit(Op.MOVE, dest, r.reg, 0);
    } else if (r.kind === 'upval') {
      this.emit(Op.GETUPVAL, dest, r.idx, 0);
    } else {
      this.emit(Op.GETGLOBAL, dest, 0, 0, this.addConst({ kind: 'string', value: name }));
    }
  }

  private storeVar(name: string, src: number): void {
    const r = this.resolve(name);
    if (r.kind === 'local') {
      if (r.reg !== src) this.emit(Op.MOVE, r.reg, src, 0);
    } else if (r.kind === 'upval') {
      this.emit(Op.SETUPVAL, src, r.idx, 0);
    } else {
      this.emit(Op.SETGLOBAL, src, 0, 0, this.addConst({ kind: 'string', value: name }));
    }
  }

  private compileBlock(block: Block): void {
    for (const stmt of block.body) this.compileStmt(stmt);
  }

  private compileStmt(stmt: Statement): void {
    switch (stmt.kind) {
      case 'LocalAssign': {
        for (let i = 0; i < stmt.names.length; i++) {
          const r = this.allocReg();
          if (i < stmt.values.length) this.compileExpr(stmt.values[i], r);
          else this.emit(Op.LOADNIL, r, r, 0);
          this.locals.push({ name: stmt.names[i], reg: r });
        }
        break;
      }
      case 'Assign': {
        const saved = this.freeReg;
        const valueRegs: number[] = [];
        for (const v of stmt.values) {
          const r = this.allocReg();
          this.compileExpr(v, r);
          valueRegs.push(r);
        }
        for (let i = 0; i < stmt.targets.length; i++) {
          const t = stmt.targets[i];
          let v = valueRegs[i];
          if (v === undefined) { v = this.allocReg(); this.emit(Op.LOADNIL, v); }
          if (t.kind === 'Ident') {
            this.storeVar(t.name, v);
          } else if (t.kind === 'Field') {
            const o = this.allocReg();
            this.compileExpr(t.obj, o);
            const k = this.allocReg();
            this.emit(Op.LOADK, k, 0, 0, this.addConst({ kind: 'string', value: t.name }));
            this.emit(Op.SETTABLE, o, k, v);
            this.freeRegs(2);
          } else if (t.kind === 'Index') {
            const o = this.allocReg(), k = this.allocReg();
            this.compileExpr(t.obj, o);
            this.compileExpr(t.key, k);
            this.emit(Op.SETTABLE, o, k, v);
            this.freeRegs(2);
          }
        }
        this.freeReg = saved;
        break;
      }
      case 'CallStmt': {
        const saved = this.freeReg;
        const r = this.allocReg();
        this.compileExpr(stmt.expr, r);
        this.freeReg = saved;
        break;
      }
      case 'Return': {
        const saved = this.freeReg;
        if (stmt.values.length === 0) {
          this.emit(Op.RETURN, 0, 1, 0);
        } else {
          const base = this.freeReg;
          for (let i = 0; i < stmt.values.length; i++) {
            const r = this.allocReg();
            this.compileExpr(stmt.values[i], r);
          }
          this.emit(Op.RETURN, base, stmt.values.length + 1, 0);
        }
        this.freeReg = saved;
        break;
      }
      case 'If': {
        const endJumps: number[] = [];
        for (const clause of stmt.clauses) {
          const saved = this.freeReg;
          const condR = this.allocReg();
          this.compileExpr(clause.cond, condR);
          this.emit(Op.TEST, condR, 0, 1);
          const skipBody = this.jmpPlaceholder();
          this.freeReg = saved;
          this.compileBlock(clause.body);
          const endJ = this.jmpPlaceholder();
          endJumps.push(endJ);
          this.patchJmp(skipBody);
        }
        if (stmt.elseBody) this.compileBlock(stmt.elseBody);
        for (const j of endJumps) this.patchJmp(j);
        break;
      }
      case 'While': {
        const start = this.pc();
        const saved = this.freeReg;
        const condR = this.allocReg();
        this.compileExpr(stmt.cond, condR);
        this.emit(Op.TEST, condR, 0, 1);
        const exit = this.jmpPlaceholder();
        this.freeReg = saved;
        this.compileBlock(stmt.body);
        const backJmp = this.pc();
        this.emit(Op.JMP, 0, 0, 0, 0);
        this.patchJmp(exit);
        this.chunk.code[backJmp].bx = start - backJmp - 1;
        break;
      }
      case 'Repeat': {
        const start = this.pc();
        this.compileBlock(stmt.body);
        const saved = this.freeReg;
        const condR = this.allocReg();
        this.compileExpr(stmt.cond, condR);
        this.emit(Op.TEST, condR, 0, 1);
        const exit = this.jmpPlaceholder();
        this.freeReg = saved;
        const backJmp = this.pc();
        this.emit(Op.JMP, 0, 0, 0, 0);
        this.chunk.code[backJmp].bx = start - backJmp - 1;
        this.patchJmp(exit);
        break;
      }
      case 'ForNum': {
        const saved = this.freeReg;
        const base = this.freeReg;
        const startR = this.allocReg();
        const limitR = this.allocReg();
        const stepR = this.allocReg();
        this.compileExpr(stmt.start, startR);
        this.compileExpr(stmt.end, limitR);
        if (stmt.step) this.compileExpr(stmt.step, stepR);
        else this.emit(Op.LOADK, stepR, 0, 0, this.addConst({ kind: 'number', value: 1 }));
        const forPrepIdx = this.emit(Op.FORPREP, base, 0, 0, 0);
        const varR = this.allocReg();
        this.locals.push({ name: stmt.varName, reg: varR });
        const bodyStart = this.pc();
        this.compileBlock(stmt.body);
        const forLoopIdx = this.pc();
        this.emit(Op.FORLOOP, base, 0, 0, 0);
        this.chunk.code[forPrepIdx].bx = forLoopIdx - forPrepIdx - 1;
        this.chunk.code[forLoopIdx].bx = bodyStart - forLoopIdx - 1;
        this.freeReg = saved;
        break;
      }
      case 'ForIn': {
        const saved = this.freeReg;
        const iterR = this.allocReg();
        this.compileExpr(stmt.exprs[0] ?? { kind: 'Nil' }, iterR);
        const stateR = this.allocReg();
        this.compileExpr(stmt.exprs[1] ?? { kind: 'Nil' }, stateR);
        const ctrlR = this.allocReg();
        this.compileExpr(stmt.exprs[2] ?? { kind: 'Nil' }, ctrlR);
        const loopStart = this.pc();
        const base = this.freeReg;
        this.emit(Op.MOVE, base, iterR, 0);
        this.emit(Op.MOVE, base + 1, stateR, 0);
        this.emit(Op.MOVE, base + 2, ctrlR, 0);
        this.allocReg(); this.allocReg(); this.allocReg();
        this.emit(Op.CALL, base, 3, stmt.names.length + 1);
        const varRegs: number[] = [];
        for (let i = 0; i < stmt.names.length; i++) {
          const r = this.allocReg();
          this.emit(Op.MOVE, r, base + i, 0);
          this.locals.push({ name: stmt.names[i], reg: r });
          varRegs.push(r);
        }
        this.emit(Op.TEST, varRegs[0], 0, 1);
        const exitJ = this.jmpPlaceholder();
        this.compileBlock(stmt.body);
        const backJmp = this.pc();
        this.emit(Op.JMP, 0, 0, 0, 0);
        this.chunk.code[backJmp].bx = loopStart - backJmp - 1;
        this.patchJmp(exitJ);
        this.freeReg = saved;
        break;
      }
      case 'Do': {
        const saved = this.locals.length;
        this.compileBlock(stmt.body);
        this.locals.length = saved;
        break;
      }
      case 'Break': {
        this.emit(Op.JMP, 0, 0, 0, 0);
        break;
      }
      case 'FuncDecl': {
        this.compileFuncDecl(stmt);
        break;
      }
      case 'LocalFunc': {
        this.compileLocalFunc(stmt);
        break;
      }
    }
  }

  private compileFuncDecl(stmt: Extract<Statement, { kind: 'FuncDecl' }>): void {
    const parts = stmt.name.split(/[.:]/);
    const isMethod = stmt.isMethod;
    const tail = parts[parts.length - 1];
    const headPath = parts.slice(0, -1);
    const sub = new Compiler(this, stmt.params.length + (isMethod ? 1 : 0), stmt.isVararg);
    if (isMethod) {
      sub.locals.push({ name: 'self', reg: 1 });
      sub.freeReg = 2; sub.maxReg = 2;
    }
    for (let i = 0; i < stmt.params.length; i++) {
      sub.locals.push({ name: stmt.params[i], reg: (isMethod ? 2 : 1) + i });
    }
    sub.freeReg = Math.max(sub.freeReg, stmt.params.length + (isMethod ? 1 : 0) + 1);
    sub.maxReg = Math.max(sub.maxReg, sub.freeReg);
    sub.compileBlock(stmt.body);
    sub.emit(Op.RETURN, 0, 1, 0);
    sub.chunk.maxStack = sub.maxReg + 2;
    sub.chunk.upvals = sub.upvals.map(u => ({ instack: u.instack, index: u.index }));
    const protoIdx = this.chunk.functions.length;
    this.chunk.functions.push(sub.chunk);

    const saved = this.freeReg;
    const closureR = this.allocReg();
    this.emit(Op.CLOSURE, closureR, 0, 0, protoIdx);
    for (const u of sub.upvals) this.emit(Op.MOVE, u.instack ? 1 : 0, u.index, 0);

    if (headPath.length === 0) {
      this.storeVar(tail, closureR);
    } else {
      const objR = this.allocReg();
      this.loadVar(headPath[0], objR);
      for (let i = 1; i < headPath.length; i++) {
        const nextR = this.allocReg(), keyR = this.allocReg();
        this.emit(Op.LOADK, keyR, 0, 0, this.addConst({ kind: 'string', value: headPath[i] }));
        this.emit(Op.GETTABLE, nextR, objR, keyR);
        this.freeRegs(2);
      }
      const keyR = this.allocReg();
      this.emit(Op.LOADK, keyR, 0, 0, this.addConst({ kind: 'string', value: tail }));
      this.emit(Op.SETTABLE, objR, keyR, closureR);
      this.freeRegs(2);
    }
    this.freeReg = saved;
  }

  private compileLocalFunc(stmt: Extract<Statement, { kind: 'LocalFunc' }>): void {
    const localR = this.allocReg();
    this.locals.push({ name: stmt.name, reg: localR });
    const sub = new Compiler(this, stmt.params.length, stmt.isVararg);
    for (let i = 0; i < stmt.params.length; i++) sub.locals.push({ name: stmt.params[i], reg: i + 1 });
    sub.freeReg = stmt.params.length + 1;
    sub.maxReg = stmt.params.length + 1;
    sub.compileBlock(stmt.body);
    sub.emit(Op.RETURN, 0, 1, 0);
    sub.chunk.maxStack = sub.maxReg + 2;
    sub.chunk.upvals = sub.upvals.map(u => ({ instack: u.instack, index: u.index }));
    const protoIdx = this.chunk.functions.length;
    this.chunk.functions.push(sub.chunk);
    this.emit(Op.CLOSURE, localR, 0, 0, protoIdx);
    for (const u of sub.upvals) this.emit(Op.MOVE, u.instack ? 1 : 0, u.index, 0);
  }

  private compileExpr(expr: Expression, dest: number): void {
    switch (expr.kind) {
      case 'Nil': this.emit(Op.LOADNIL, dest, dest, 0); break;
      case 'True': this.emit(Op.LOADBOOL, dest, 1, 0); break;
      case 'False': this.emit(Op.LOADBOOL, dest, 0, 0); break;
      case 'Number':
        this.emit(Op.LOADK, dest, 0, 0, this.addConst({ kind: 'number', value: Number(expr.value) }));
        break;
      case 'String':
        this.emit(Op.LOADK, dest, 0, 0, this.addConst({ kind: 'string', value: expr.value }));
        break;
      case 'Ident': this.loadVar(expr.name, dest); break;
      case 'Vararg': this.emit(Op.VARARG, dest, 0, 0); break;
      case 'Paren': this.compileExpr(expr.expr, dest); break;
      case 'BinOp': {
        const saved = this.freeReg;
        const l = this.allocReg(), r = this.allocReg();
        this.compileExpr(expr.left, l);
        this.compileExpr(expr.right, r);
        const arithMap: Record<string, Op> = {
          '+': Op.ADD, '-': Op.SUB, '*': Op.MUL, '/': Op.DIV,
          '%': Op.MOD, '^': Op.POW,
        };
        if (arithMap[expr.op] !== undefined) {
          this.emit(arithMap[expr.op], dest, l, r);
        } else if (expr.op === '..') {
          this.emit(Op.CONCAT, dest, l, r);
        } else if (expr.op === '==') {
          this.emit(Op.EQ, 0, l, r); this.emit(Op.MOVE, dest, 0, 0);
        } else if (expr.op === '<') {
          this.emit(Op.LT, 0, l, r); this.emit(Op.MOVE, dest, 0, 0);
        } else if (expr.op === '<=') {
          this.emit(Op.LE, 0, l, r); this.emit(Op.MOVE, dest, 0, 0);
        } else if (expr.op === '>') {
          this.emit(Op.LT, 0, r, l); this.emit(Op.MOVE, dest, 0, 0);
        } else if (expr.op === '>=') {
          this.emit(Op.LE, 0, r, l); this.emit(Op.MOVE, dest, 0, 0);
        } else if (expr.op === '~=') {
          this.emit(Op.EQ, 0, l, r); this.emit(Op.NOT, dest, 0, 0);
        } else if (expr.op === 'and') {
          this.compileExpr(expr.left, dest);
          this.emit(Op.TEST, dest, 0, 1);
          const skip = this.jmpPlaceholder();
          this.compileExpr(expr.right, dest);
          this.patchJmp(skip);
        } else if (expr.op === 'or') {
          this.compileExpr(expr.left, dest);
          this.emit(Op.TEST, dest, 0, 0);
          const skip = this.jmpPlaceholder();
          this.compileExpr(expr.right, dest);
          this.patchJmp(skip);
        }
        this.freeReg = saved;
        break;
      }
      case 'UnOp': {
        const saved = this.freeReg;
        const t = this.allocReg();
        this.compileExpr(expr.operand, t);
        if (expr.op === '-') this.emit(Op.UNM, dest, t, 0);
        else if (expr.op === 'not') this.emit(Op.NOT, dest, t, 0);
        else if (expr.op === '#') this.emit(Op.LEN, dest, t, 0);
        this.freeReg = saved;
        break;
      }
      case 'Table': {
        const saved = this.freeReg;
        this.emit(Op.NEWTABLE, dest, expr.fields.length, 0);
        let arrayIdx = 1;
        for (const f of expr.fields) {
          if (f.kind === 'array') {
            const v = this.allocReg();
            this.compileExpr(f.value, v);
            const k = this.allocReg();
            this.emit(Op.LOADK, k, 0, 0, this.addConst({ kind: 'number', value: arrayIdx }));
            this.emit(Op.SETTABLE, dest, k, v);
            this.freeRegs(2);
            arrayIdx++;
          } else if (f.kind === 'named') {
            const v = this.allocReg();
            this.compileExpr(f.value, v);
            const k = this.allocReg();
            this.emit(Op.LOADK, k, 0, 0, this.addConst({ kind: 'string', value: f.name! }));
            this.emit(Op.SETTABLE, dest, k, v);
            this.freeRegs(2);
          } else {
            const k = this.allocReg(), v = this.allocReg();
            this.compileExpr(f.key!, k);
            this.compileExpr(f.value, v);
            this.emit(Op.SETTABLE, dest, k, v);
            this.freeRegs(2);
          }
        }
        this.freeReg = saved;
        break;
      }
      case 'Index': {
        const saved = this.freeReg;
        const o = this.allocReg(), k = this.allocReg();
        this.compileExpr(expr.obj, o);
        this.compileExpr(expr.key, k);
        this.emit(Op.GETTABLE, dest, o, k);
        this.freeReg = saved;
        break;
      }
      case 'Field': {
        const saved = this.freeReg;
        const o = this.allocReg();
        this.compileExpr(expr.obj, o);
        const k = this.allocReg();
        this.emit(Op.LOADK, k, 0, 0, this.addConst({ kind: 'string', value: expr.name }));
        this.emit(Op.GETTABLE, dest, o, k);
        this.freeReg = saved;
        break;
      }
      case 'Call': {
        const saved = this.freeReg;
        const base = this.freeReg;
        const fR = this.allocReg();
        this.compileExpr(expr.func, fR);
        for (const arg of expr.args) {
          const r = this.allocReg();
          this.compileExpr(arg, r);
        }
        this.emit(Op.CALL, base, expr.args.length + 1, 2);
        this.emit(Op.MOVE, dest, base, 0);
        this.freeReg = saved;
        break;
      }
      case 'MethodCall': {
        const saved = this.freeReg;
        const base = this.freeReg;
        const objR = this.allocReg();
        this.compileExpr(expr.obj, objR);
        const keyR = this.allocReg();
        this.emit(Op.LOADK, keyR, 0, 0, this.addConst({ kind: 'string', value: expr.name }));
        this.emit(Op.GETTABLE, base, objR, keyR);
        this.allocReg();
        this.emit(Op.MOVE, base + 1, objR, 0);
        for (const arg of expr.args) {
          const r = this.allocReg();
          this.compileExpr(arg, r);
        }
        this.emit(Op.CALL, base, expr.args.length + 2, 2);
        this.emit(Op.MOVE, dest, base, 0);
        this.freeReg = saved;
        break;
      }
      case 'Func': {
        const sub = new Compiler(this, expr.params.length, expr.isVararg);
        for (let i = 0; i < expr.params.length; i++) {
          sub.locals.push({ name: expr.params[i], reg: i + 1 });
        }
        sub.freeReg = expr.params.length + 1;
        sub.maxReg = expr.params.length + 1;
        sub.compileBlock(expr.body);
        sub.emit(Op.RETURN, 0, 1, 0);
        sub.chunk.maxStack = sub.maxReg + 2;
        sub.chunk.upvals = sub.upvals.map(u => ({ instack: u.instack, index: u.index }));
        const protoIdx = this.chunk.functions.length;
        this.chunk.functions.push(sub.chunk);
        this.emit(Op.CLOSURE, dest, 0, 0, protoIdx);
        for (const u of sub.upvals) this.emit(Op.MOVE, u.instack ? 1 : 0, u.index, 0);
        break;
      }
    }
  }
}

export function compileAST(ast: Block): Chunk {
  const c = new Compiler(null, 0, true);
  return c.compile(ast);
}
