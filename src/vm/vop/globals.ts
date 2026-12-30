import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpGetGlobal extends VOpcode {
  readonly op = Op.GETGLOBAL;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = G[K[Bx]]
    return `R[I[2]]=G[K[I[5]]]`;
  }
}

export class VOpSetGlobal extends VOpcode {
  readonly op = Op.SETGLOBAL;
  GetObfuscated(_ctx: VMContext): string {
    // G[K[Bx]] = R[A]
    return `G[K[I[5]]]=R[I[2]]`;
  }
}

export class VOpGetUpval extends VOpcode {
  readonly op = Op.GETUPVAL;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = U[B]
    return `R[I[2]]=U[I[3]]`;
  }
}

export class VOpSetUpval extends VOpcode {
  readonly op = Op.SETUPVAL;
  GetObfuscated(_ctx: VMContext): string {
    // U[B] = R[A]
    return `U[I[3]]=R[I[2]]`;
  }
}
