import { Parser } from './src/parser.js';
import { compileAST } from './src/vm/compiler.js';

const src = process.argv[2] ?? 'local x = 42 print(x)';
console.log('parsing...');
const ast = new Parser(src).parse();
console.log('parsed, body length:', ast.body.length);

console.log('compiling...');
// Add timeout
const timeout = setTimeout(() => {
  console.log('TIMEOUT — compiler hung');
  process.exit(2);
}, 3000);

try {
  const chunk = compileAST(ast);
  clearTimeout(timeout);
  console.log('compiled. code length:', chunk.code.length);
  console.log('constants:', chunk.constants.length);
  console.log('functions:', chunk.functions.length);
} catch (e) {
  clearTimeout(timeout);
  console.error('error:', e.message);
  console.error(e.stack);
}
