import type { Op } from './op.js';

/**
 * One instruction in our IR.
 *
 * Three operand encodings (matching Lua 5.1):
 *   - iABC:  a, b, c (8-bit each)
 *   - iABx:  a, bx (9-bit B + C combined into 18-bit Bx)
 *   - iAsBx: a, bx (Bx with bias for signed offsets)
 *
 * We store all fields; the compiler sets what it uses.
 * `bx` is set for iABx/iAsBx opcodes. `a`/`b`/`c` for iABC.
 */
export interface Instruction {
  op: Op;
  a: number;
  b: number;
  c: number;
  bx?: number;

  // Attached by IsUsed / mutation / superop passes
  vOpcode?: any;
  writtenOpcode?: any;
  data?: {
    mutated?: any;
    superOp?: any;
  };
}
