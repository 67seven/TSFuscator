import { Parser } from './src/parser.js';
import { compileAST } from './src/vm/compiler.js';
import { GenerateVM } from './src/vm/generate.js';

const src = 'local x = 42 print(x)';
const ast = new Parser(src).parse();
const chunk = compileAST(ast);
console.log('compiled ok:', chunk.code.length, 'instructions');

const vm = GenerateVM(chunk, {
  Mutate: false,
  SuperOperators: false,
  BytecodeCompress: true,
  XOR_KEY: [1, 2, 3, 4],
  seed: 42,
});
console.log('VM generated. length:', vm.length);
console.log('first 300 chars:');
console.log(vm.slice(0, 300));
