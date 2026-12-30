export * from './loads.js';
export * from './arith.js';
export * from './unary.js';
export * from './compare.js';
export * from './jumps.js';
export * from './loops.js';
export * from './tables.js';
export * from './globals.js';
export * from './calls.js';
export * from './closures.js';
export * from './varargs.js';
export * from './placeholder.js';

import type { VOpcode } from '../vopcode.js';

import { VOpLoadK, VOpLoadNil, VOpLoadBool, VOpMove } from './loads.js';
import { VOpAdd, VOpSub, VOpMul, VOpDiv, VOpMod, VOpPow, VOpConcat } from './arith.js';
import { VOpUnm, VOpNot, VOpLen } from './unary.js';
import { VOpEq, VOpLt, VOpLe } from './compare.js';
import { VOpJmp, VOpTest, VOpTestSet } from './jumps.js';
import { VOpForPrep, VOpForLoop, VOpTForLoop } from './loops.js';
import { VOpNewTable, VOpGetTable, VOpSetTable, VOpSelf, VOpSetList } from './tables.js';
import { VOpGetGlobal, VOpSetGlobal, VOpGetUpval, VOpSetUpval } from './globals.js';
import { VOpCall, VOpTailCall, VOpReturn } from './calls.js';
import { VOpClosure } from './closures.js';
import { VOpVararg } from './varargs.js';

export function allVOpcodes(): VOpcode[] {
  return [
    new VOpMove(), new VOpLoadK(), new VOpLoadBool(), new VOpLoadNil(),
    new VOpGetUpval(), new VOpGetGlobal(), new VOpGetTable(),
    new VOpSetGlobal(), new VOpSetUpval(), new VOpSetTable(),
    new VOpNewTable(), new VOpSelf(),
    new VOpAdd(), new VOpSub(), new VOpMul(), new VOpDiv(),
    new VOpMod(), new VOpPow(),
    new VOpUnm(), new VOpNot(), new VOpLen(),
    new VOpConcat(),
    new VOpJmp(),
    new VOpEq(), new VOpLt(), new VOpLe(),
    new VOpTest(), new VOpTestSet(),
    new VOpCall(), new VOpTailCall(), new VOpReturn(),
    new VOpForLoop(), new VOpForPrep(), new VOpTForLoop(),
    new VOpSetList(),
    new VOpClosure(), new VOpVararg(),
  ];
}
