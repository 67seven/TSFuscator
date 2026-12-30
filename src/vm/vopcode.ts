import type { Op } from '../opcodes/op.js';
import type { Instruction } from '../opcodes/instruction.js';

export interface VMContext {
  InstructionMapping: Map<Instruction, VOpcode>;
  VOpcodeList: VOpcode[];
  ChunkSteps: string[];
  BytecodeCompress: boolean;
  Mutate: boolean;
  SuperOperators: boolean;
  XOR_KEY: number[];
  seed: number;
}

export abstract class VOpcode {
  abstract readonly op: Op;
  VIndex = -1;

  IsInstruction(ins: Instruction): boolean {
    return ins.op === this.op;
  }

  abstract GetObfuscated(ctx: VMContext): string;
}
