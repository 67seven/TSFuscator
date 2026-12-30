import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpNewTable extends VOpcode {
  readonly op = Op.NEWTABLE;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = {} (preallocate B array slots, C hash slots)
    return `R[I[2]]={}`;
  }
}

export class VOpGetTable extends VOpcode {
  readonly op = Op.GETTABLE;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = R[B][C]
    return `R[I[2]]=R[I[3]][R[I[4]]]`;
  }
}

export class VOpSetTable extends VOpcode {
  readonly op = Op.SETTABLE;
  GetObfuscated(_ctx: VMContext): string {
    // R[A][B] = C
    return `R[I[2]][R[I[3]]]=R[I[4]]`;
  }
}

export class VOpSelf extends VOpcode {
  readonly op = Op.SELF;
  GetObfuscated(_ctx: VMContext): string {
    // R[A+1] = R[B]; R[A] = R[B][C]  (method call prep)
    return `R[I[2]+1]=R[I[3]]R[I[2]]=R[I[3]][K[I[4]]]`;
  }
}

export class VOpSetList extends VOpcode {
  readonly op = Op.SETLIST;
  GetObfuscated(_ctx: VMContext): string {
    // Set array part of table R[A] with values from R[A+1..A+B], starting at C*FPF
    // Simplified: append B values from registers
    return `do local t=R[I[2]]local n=I[3]local base=(I[4]-1)*(I[5] or 50)for i=1,n do t[base+i]=R[I[2]+i]end end`;
  }
}
