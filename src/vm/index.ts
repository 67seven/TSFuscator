export { Compiler, compileAST } from './compiler.js';
export { GenerateVM, type VMSettings } from './generate.js';
export { IsUsed } from './isused.js';
export { GenerateMutations, FoldMutations, OpMutated } from './mutation.js';
export { GenerateSuperOperators, FoldAdditionalSuperOperators, OpSuperOperator } from './superop.js';
export { buildDispatchTree } from './dispatch.js';
export { VOpcode, type VMContext } from './vopcode.js';
