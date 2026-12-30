import type { Instruction } from './instruction.js';

/**
 * A Lua 5.1 constant in the constant pool.
 * Numbers, strings, booleans, and nil.
 */
export type Constant =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'nil' };

/**
 * Upvalue descriptor — where an upvalue comes from.
 * `instack` true means it's a local variable in the enclosing function.
 * `index` is the register number (if instack) or the upvalue index (if not).
 */
export interface UpvalDesc {
  instack: boolean;
  index: number;
}

/**
 * One Lua 5.1 function prototype (chunk).
 *
 * Matches the shape of `Proto` in Lua 5.1's `Proto` struct:
 *   code, constants, upvalues, nested protos, numParams, isVararg, maxStacksize
 */
export interface Chunk {
  code: Instruction[];
  constants: Constant[];
  functions: Chunk[];
  numParams: number;
  isVararg: boolean;
  maxStack: number;
  upvals: UpvalDesc[];
  lineInfo?: number[];
}

export function makeChunk(opts?: Partial<Chunk>): Chunk {
  return {
    code: [],
    constants: [],
    functions: [],
    numParams: 0,
    isVararg: false,
    maxStack: 0,
    upvals: [],
    ...opts,
  };
}
