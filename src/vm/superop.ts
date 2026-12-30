import type { Chunk } from '../opcodes/chunk.js';
import type { Instruction } from '../opcodes/instruction.js';
import type { Op } from '../opcodes/op.js';
import { VOpcode, type VMContext } from './vopcode.js';

/**
 * Super-operator: a composite instruction that folds several consecutive
 * vopcodes into one. The composite's GetObfuscated just emits each
 * sub-op's body in sequence.
 *
 * Obfuscation value: control flow becomes harder to read — a single
 * branch in the dispatch tree executes several Lua operations.
 */
export class OpSuperOperator extends VOpcode {
  readonly op: Op;
  readonly subOps: VOpcode[];

  constructor(subOps: VOpcode[], fakeOp: Op) {
    super();
    this.op = fakeOp;
    this.subOps = subOps;
  }

  IsInstruction(): boolean {
    return false;  // matching is done separately in FoldAdditionalSuperOperators
  }

  GetObfuscated(ctx: VMContext): string {
    return this.subOps.map(s => s.GetObfuscated(ctx)).join(' ');
  }
}

/**
 * Instructions that must NOT be folded across — they represent
 * control-flow boundaries or multi-slot data.
 */
const SKIP_OPS: Set<Op> = new Set([
  22, // CONCAT
  23, // JMP
  24, // EQ
  25, // LT
  26, // LE
  27, // TEST
  28, // TESTSET
  30, // TAILCALL
  31, // RETURN
  32, // FORLOOP
  33, // FORPREP
  34, // TFORLOOP
  35, // SETLIST
  36, // CLOSE
  37, // CLOSURE
]);

/**
 * Scan a chunk and find contiguous runs of foldable vopcodes.
 * Requires at least `minSize` and at most `maxSize` instructions.
 */
export function GenerateSuperOperators(
  chunk: Chunk,
  minSize: number,
  maxSize: number,
): OpSuperOperator[] {
  const out: OpSuperOperator[] = [];

  const walk = (c: Chunk): void => {
    const skip = new Set<number>();

    // Same closure+upval skip logic
    for (let i = 0; i < c.code.length; i++) {
      const ins = c.code[i];
      if (ins.op === 36) {
        const protoIdx = ins.bx ?? ins.b;
        const proto = c.functions[protoIdx];
        if (proto) {
          for (let k = 1; k <= proto.upvals.length; k++) skip.add(i + k);
        }
      }
    }

    let i = 0;
    while (i < c.code.length) {
      if (skip.has(i)) { i++; continue; }
      const ins = c.code[i];
      if (SKIP_OPS.has(ins.op)) { i++; continue; }

      const run: VOpcode[] = [];
      let j = i;
      while (j < c.code.length && !skip.has(j) && !SKIP_OPS.has(c.code[j].op)) {
        const v = c.code[j].data?.mutated ?? c.code[j].vOpcode;
        if (!v) break;
        run.push(v);
        j++;
        if (run.length >= maxSize) break;
      }
      if (run.length >= minSize) {
        out.push(new OpSuperOperator(run, run[0].op));
        i = j;
      } else {
        i++;
      }
    }

    for (const fn of c.functions) walk(fn);
  };

  walk(chunk);
  return out;
}

/**
 * Find instructions in the chunk whose sequence matches any generated
 * super-op, and fold them: the first instruction's writtenOpcode becomes
 * the super-op, all subsequent instructions get a placeholder.
 */
export function FoldAdditionalSuperOperators(
  chunk: Chunk,
  superOps: OpSuperOperator[],
  used: Set<OpSuperOperator>,
): void {
  if (superOps.length === 0) return;

  const walk = (c: Chunk): void => {
    let i = 0;
    while (i < c.code.length) {
      let matched = false;
      for (const sop of superOps) {
        if (i + sop.subOps.length > c.code.length) continue;

        let ok = true;
        for (let k = 0; k < sop.subOps.length; k++) {
          const ins = c.code[i + k];
          const insVop = ins.data?.mutated ?? ins.vOpcode;
          if (!insVop || insVop.op !== sop.subOps[k].op) { ok = false; break; }
        }
        if (!ok) continue;

        // Fold: first instruction becomes the super-op, rest become placeholders
        c.code[i].writtenOpcode = sop;
        for (let k = 1; k < sop.subOps.length; k++) {
          c.code[i + k].writtenOpcode = VOpPlaceholder.get();
        }
        used.add(sop);
        i += sop.subOps.length;
        matched = true;
        break;
      }
      if (!matched) i++;
    }

    for (const fn of c.functions) walk(fn);
  };

  walk(chunk);
}

/**
 * Singleton placeholder vopcode — used to fill slots after superop folding.
 */
class VOpPlaceholder extends VOpcode {
  readonly op: Op = 0;
  private static _inst: VOpPlaceholder | null = null;
  static get(): VOpPlaceholder {
    if (!VOpPlaceholder._inst) VOpPlaceholder._inst = new VOpPlaceholder();
    return VOpPlaceholder._inst;
  }
  IsInstruction(): boolean { return false; }
  GetObfuscated(): string { return ''; }
}
