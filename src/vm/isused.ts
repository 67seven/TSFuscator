import type { Chunk } from '../opcodes/chunk.js';
import type { Instruction } from '../opcodes/instruction.js';
import type { VOpcode, VMContext } from './vopcode.js';

/**
 * Walk a Chunk and all nested function chunks. For each instruction,
 * if a VOpcode claims it via IsInstruction, attach it to the instruction
 * and record it in `ctx.InstructionMapping`.
 *
 * Returns true if at least one instruction matched the given vop.
 */
export function IsUsed(chunk: Chunk, vop: VOpcode, ctx: VMContext): boolean {
  let used = false;

  const walk = (c: Chunk): void => {
    for (const ins of c.code) {
      if (ins.vOpcode) continue;  // already assigned
      if (vop.IsInstruction(ins)) {
        used = true;
        if (!ctx.InstructionMapping.has(ins)) {
          ctx.InstructionMapping.set(ins, vop);
        }
        ins.vOpcode = vop;
      }
    }
    for (const fn of c.functions) walk(fn);
  };

  walk(chunk);
  return used;
}
