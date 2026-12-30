import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

// In Lua 5.1, arithmetic ops read operands from registers OR constants
// based on the RK encoding: if bit 8 of the operand is set, it's a
// constant index; otherwise it's a register. We simplify by always
// treating B and C as register indices in our IR (the compiler
// resolves constants into registers before emitting).
//
// NOTE: A full implementation would handle RK — this is a simplification.
// The VM still works because the compiler is responsible for producing
// register-based operands.

export class VOpAdd extends VOpcode {
  readonly op = Op.ADD;
  GetObfuscated(_ctx: VMContext): string {
    return `R[I[2]]=R[I[3]]+R[I[4]]`;
  }
}

export class VOpSub extends VOpcode {
  readonly op = Op.SUB;
  GetObfuscated(_ctx: VMContext): string {
    return `R[I[2]]=R[I[3]]-R[I[4]]`;
  }
}

export class VOpMul extends VOpcode {
  readonly op = Op.MUL;
  GetObfuscated(_ctx: VMContext): string {
    return `R[I[2]]=R[I[3]]*R[I[4]]`;
  }
}

export class VOpDiv extends VOpcode {
  readonly op = Op.DIV;
  GetObfuscated(_ctx: VMContext): string {
    return `R[I[2]]=R[I[3]]/R[I[4]]`;
  }
}

export class VOpMod extends VOpcode {
  readonly op = Op.MOD;
  GetObfuscated(_ctx: VMContext): string {
    return `R[I[2]]=R[I[3]]%R[I[4]]`;
  }
}

export class VOpPow extends VOpcode {
  readonly op = Op.POW;
  GetObfuscated(_ctx: VMContext): string {
    return `R[I[2]]=R[I[3]]^R[I[4]]`;
  }
}

export class VOpConcat extends VOpcode {
  readonly op = Op.CONCAT;
  GetObfuscated(_ctx: VMContext): string {
    // CONCAT: R[A] = R[B] .. R[B+1] .. ... .. R[C]
    return `do local s=R[I[3]]for i=I[3]+1,I[4] do s=s..R[i]end R[I[2]]=s end`;
  }
}
