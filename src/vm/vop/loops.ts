import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpForPrep extends VOpcode {
  readonly op = Op.FORPREP;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = R[A] - R[A+2]; pc = pc + Bx (jump past loop body)
    return `R[I[2]]=R[I[2]]-R[I[2]+2]pc=pc+I[5]-1`;
  }
}

export class VOpForLoop extends VOpcode {
  readonly op = Op.FORLOOP;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = R[A] + R[A+2]
    // if R[A] <= R[A+1] then { R[A+3] = R[A]; pc = pc + Bx } end
    return `do R[I[2]]=R[I[2]]+R[I[2]+2]if R[I[2]]<=R[I[2]+1]then R[I[2]+3]=R[I[2]]pc=pc+I[5]-1 end end`;
  }
}

export class VOpTForLoop extends VOpcode {
  readonly op = Op.TFORLOOP;
  GetObfuscated(_ctx: VMContext): string {
    // Generic for-loop iteration: call iterator
    // Very complex in real Lua; simplified here
    return `do local g=R[I[2]]local s=R[I[2]+1]local c=R[I[2]+2]local r={g(s,c)}R[I[2]+2]=r[1]if r[1]~=nil then R[I[2]+3]=r[1]else pc=pc+1 end end`;
  }
}
