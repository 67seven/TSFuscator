import { VOpcode, type VMContext } from '../vopcode.js';
import { Op } from '../../opcodes/op.js';

/**
 * A no-op VOpcode used as filler in the code array after super-operator
 * folding. Its GetObfuscated returns empty string — the super-operator
 * preceding it emits the composite body.
 */
export class VOpPlaceholder extends VOpcode {
  readonly op = Op.MOVE;
  IsInstruction(): boolean { return false; }
  GetObfuscated(_ctx: VMContext): string { return ''; }
}
