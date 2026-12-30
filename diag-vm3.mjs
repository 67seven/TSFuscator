import { writeFileSync } from 'node:fs';
import { Parser } from './src/parser.js';
import { compileAST } from './src/vm/compiler.js';
import { GenerateVM } from './src/vm/generate.js';

const src = process.argv[2] ?? 'local x = 42 print(x)';
console.log('source:', src);
const ast = new Parser(src).parse();
const chunk = compileAST(ast);
console.log('compiled:', chunk.code.length, 'instructions');

const vm = GenerateVM(chunk, {
  Mutate: false,
  SuperOperators: false,
  BytecodeCompress: true,
  XOR_KEY: [1, 2, 3, 4],
  seed: 42,
});

writeFileSync('vm-out.lua', vm);
console.log('Wrote vm-out.lua (' + vm.length + ' chars)');
