import { readFileSync, writeFileSync } from 'node:fs';
import { obfuscate, type ObfuscatorOptions } from './obfuscator.js';

function usage(): never {
  console.log(`Usage: lua-obfuscator <input.lua> [output.lua] [flags]

Flags:
  --no-rename          Skip local variable renaming
  --no-strings         Skip string encryption
  --no-numbers         Skip number encoding
  --no-minify          Skip minification
  --no-wrap            Skip the do-return wrapper
  --packer             Pack as bytecode payload with loadstring loader
  --decoy=<style>      alpha | stdlib | none  (default: alpha)
  --seed=<number>      Deterministic random seed
`);
  process.exit(1);
}

function main() {
  const argv = process.argv.slice(2);
  if (!argv.length) usage();

  let input = '', output = '';
  const opts: ObfuscatorOptions = {};

  for (const a of argv) {
    if (a === '--no-rename') opts.renameLocals = false;
    else if (a === '--no-strings') opts.encryptStrings = false;
    else if (a === '--no-numbers') opts.encodeNumbers = false;
    else if (a === '--no-minify') opts.minify = false;
    else if (a === '--no-wrap') opts.wrap = false;
    else if (a === '--packer') opts.usePacker = true;
    else if (a.startsWith('--decoy=')) opts.decoy = a.slice(8) as any;
    else if (a.startsWith('--seed=')) opts.seed = Number(a.slice(7));
    else if (!input) input = a;
    else if (!output) output = a;
  }

  const src = input === '-' ? readFileSync(0, 'utf8') : readFileSync(input, 'utf8');
  const out = obfuscate(src, opts);
  if (output) writeFileSync(output, out);
  else console.log(out);
}

main();
