import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

export class VOpClosure extends VOpcode {
  readonly op = Op.CLOSURE;
  GetObfuscated(_ctx: VMContext): string {
    // R[A] = closure(proto[Bx]) with upvalues captured per proto.upvals
    return `do local sub=P.functions[I[5]+1]local ups={}for i=1,#sub.upvals do local u=sub.upvals[i]if u.instack then ups[i]=R[u.index+1]else ups[i]=U[u.index+1]end end R[I[2]]=function(...) return _run(sub, ups, ...) end end`;
  }
}
