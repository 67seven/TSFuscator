import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpUnm extends VOpcode {
  readonly op = Op.UNM;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = -R[B]
    return `R[I[2]]=-R[I[3]]`;
  }
}

export class VOpNot extends VOpcode {
  readonly op = Op.NOT;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = not R[B]
    return `R[I[2]]=not R[I[3]]`;
  }
}

export class VOpLen extends VOpcode {
  readonly op = Op.LEN;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = #R[B]
    return `R[I[2]]=#R[I[3]]`;
  }
}
