import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

// Lua 5.1 comparisons are conditional skips:
//   if condition matches (A bit) then execute next instruction
//   else skip next instruction (typically a JMP)
// The `A` operand encodes "invert result" — if A=0, test for equality
// is inverted, etc. We use a simplified interpretation: A is unused,
// the next instruction is a conditional jump.

export class VOpEq extends VOpcode {
  readonly op = Op.EQ;
  GetObfuscated(_ctx: VMContext): string {
    // if (R[B] == R[C]) ~= (A != 0) then skip next instruction
    return `do local eq=R[I[3]]==R[I[4]]local want=I[2]~=0 if eq~=want then pc=pc+1 end end`;
  }
}

export class VOpLt extends VOpcode {
  readonly op = Op.LT;
  GetObfuscated(_ctx: VMContext): string {
    return `do local lt=R[I[3]]<R[I[4]]local want=I[2]~=0 if lt~=want then pc=pc+1 end end`;
  }
}

export class VOpLe extends VOpcode {
  readonly op = Op.LE;
  GetObfuscated(_ctx: VMContext): string {
    return `do local le=R[I[3]]<=R[I[4]]local want=I[2]~=0 if le~=want then pc=pc+1 end end`;
  }
}
