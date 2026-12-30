import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpJmp extends VOpcode {
  readonly op = Op.JMP;
  GetObfuscated(_ctx: VMContext): string {
    // pc = pc + Bx (signed offset in Bx)
    return `pc=pc+I[5]-1`;
  }
}

export class VOpTest extends VOpcode {
  readonly op = Op.TEST;
  GetObfuscated(_ctx: VMContext): string {
    // if (R[A] ~= nil) ~= (C != 0) then pc = pc + 1 end (skip next on mismatch)
    return `do local v=R[I[2]]~=nil local want=I[4]~=0 if v~=want then pc=pc+1 end end`;
  }
}

export class VOpTestSet extends VOpcode {
  readonly op = Op.TESTSET;
  GetObfuscated(_ctx: VMContext): string {
    // R[B] = R[A] (wait — actually: if R[B] matches C condition, R[A] = R[B], else skip)
    // Lua 5.1: if (R[B] ~= nil) ~= (C != 0) then pc = pc + 1 else R[A] = R[B] end
    return `if (R[I[3]]~=nil)~=(I[4]~=0) then pc=pc+1 else R[I[2]]=R[I[3]] end`;
  }
}
