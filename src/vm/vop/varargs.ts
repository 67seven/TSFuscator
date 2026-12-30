import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpVararg extends VOpcode {
  readonly op = Op.VARARG;
  GetObfuscated(_ctx: VMContext): string {
    // R[A..A+B-2] = ... (or all varargs if B=0)
    return `do local va=P.va or {}for i=1,I[3]-1 do R[I[2]+i-1]=va[i]end end`;
  }
}
