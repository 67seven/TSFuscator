import type { Instruction } from '../opcodes/instruction.js';
import type { Op } from '../opcodes/op.js';
import type { Chunk } from '../opcodes/chunk.js';
import { VOpcode, type VMContext } from './vopcode.js';

/**
 * Mutation: polymorphic variants of a vopcode.
 *
 * Each variant behaves identically to its base but has different
 * GetObfuscated output — e.g. permuting which operand is read first,
 * or inserting no-op arithmetic.
 *
 * The obfuscation value: an attacker who identifies "this dispatch
 * branch is OpAdd" only knows one of ~40 variants. The others are
 * still anonymous.
 */
export class OpMutated extends VOpcode {
  readonly op: Op;
  readonly perm: [number, number, number];

  constructor(base: VOpcode, perm: [number, number, number]) {
    super();
    this.op = base.op;
    this.perm = perm;
    this._base = base;
  }
  private _base: VOpcode;

  IsInstruction(ins: Instruction): boolean {
    return ins.op === this.op && !ins.writtenOpcode;
  }

  GetObfuscated(ctx: VMContext): string {
    // Emit base body, but wrap in a small operand-reorder prologue
    // that shuffles I[2], I[3], I[4] to new local slots
    const body = this._base.GetObfuscated(ctx);
    const [p0, p1, p2] = this.perm;
    return `do local _r={I[2],I[3],I[4]} I[2]=_r[${p0+1}] I[3]=_r[${p1+1}] I[4]=_r[${p2+1}] ${body} end`;
  }
}

/**
 * Generate `count` (35-49) polymorphic variants of a base vopcode,
 * with randomly shuffled register permutations.
 */
export function GenerateMutations(base: VOpcode): OpMutated[] {
  const perms: [number, number, number][] = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  const count = 35 + Math.floor(Math.random() * 15);
  const out: OpMutated[] = [];
  for (let i = 0; i < count; i++) {
    out.push(new OpMutated(base, perms[i % perms.length]));
  }
  // Fisher-Yates shuffle
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Walk a Chunk and replace each instruction's writtenOpcode with a
 * random applicable mutation. Tracks which mutations were actually used.
 *
 * Skips instructions after a CLOSURE — those hold upvalue descriptors,
 * not real instructions.
 */
export function FoldMutations(
  chunk: Chunk,
  mutations: OpMutated[],
  used: Set<OpMutated>,
): void {
  const walk = (c: Chunk): void => {
    const skip = new Set<number>();

    // Mark upvalue descriptor slots after each CLOSURE
    for (let i = 0; i < c.code.length; i++) {
      const ins = c.code[i];
      if (ins.op === 36 /* CLOSURE */) {
        const protoIdx = ins.bx ?? ins.b;
        const proto = c.functions[protoIdx];
        if (proto) {
          for (let k = 1; k <= proto.upvals.length; k++) skip.add(i + k);
        }
      }
    }

    for (let i = 0; i < c.code.length; i++) {
      if (skip.has(i)) continue;
      const ins = c.code[i];
      const candidates = mutations.filter(m => m.op === ins.op);
      if (candidates.length === 0) continue;

      const mut = candidates[Math.floor(Math.random() * candidates.length)];
      ins.data = ins.data ?? {};
      ins.data.mutated = mut;
      ins.writtenOpcode = mut;
      used.add(mut);
    }

    for (const fn of c.functions) walk(fn);
  };

  walk(chunk);
}
