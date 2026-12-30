import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpLoadK extends VOpcode {
  readonly op = Op.LOADK;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = K[Bx]
    return `R[I[2]]=K[I[5]]`;
  }
}

export class VOpLoadNil extends VOpcode {
  readonly op = Op.LOADNIL;
  GetObfuscated(_ctx: VMContext): string {
    // R[A..B] = nil (in Lua 5.1, LOADNIL sets registers A through B to nil)
    return `do local a,b=I[2],I[3]for i=a,b do R[i]=nil end end`;
  }
}

export class VOpLoadBool extends VOpcode {
  readonly op = Op.LOADBOOL;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = (B != 0); if C != 0 then pc = pc + 1 end
    return `R[I[2]]=(I[3]~=0)if I[4]~=0 then pc=pc+1 end`;
  }
}

export class VOpMove extends VOpcode {
  readonly op = Op.MOVE;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = R[B]
    return `R[I[2]]=R[I[3]]`;
  }
}
