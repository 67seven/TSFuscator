import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpCall extends VOpcode {
  readonly op = Op.CALL;
  GetObfuscated(_ctx: VMContext): string {
    // R[A](R[A+1], ..., R[A+B-1]) → results stored in R[A..A+C-2]
    // B = number of args + 1 (or 0 = all registers as args)
    // C = number of results + 1 (or 0 = all results)
    return `do local f=R[I[2]]local args={}for i=1,I[3]-1 do args[i]=R[I[2]+i]end local results={f(unpack(args))}for i=1,I[4]-1 do R[I[2]+i-1]=results[i]end end`;
  }
}

export class VOpTailCall extends VOpcode {
  readonly op = Op.TAILCALL;
  GetObfuscated(_ctx: VMContext): string {
    // Tail call — same as CALL but returns immediately
    return `do local f=R[I[2]]local args={}for i=1,I[3]-1 do args[i]=R[I[2]+i]end return f(unpack(args)) end`;
  }
}

export class VOpReturn extends VOpcode {
  readonly op = Op.RETURN;
  GetObfuscated(_ctx: VMContext): string {
    // Return R[A..A+B-2] (B=1 means no values, B=0 means all up to top)
    return `do local out={}for i=0,I[3]-2 do out[#out+1]=R[I[2]+i]end return unpack(out) end`;
  }
}
