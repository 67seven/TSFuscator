const fs = require('fs');
let s = fs.readFileSync('src/index.ts', 'utf8');
if (!s.includes('--packer')) {
  s = s.replace(
    '  --no-wrap            Skip the do-return wrapper',
    '  --no-wrap            Skip the do-return wrapper\n  --packer             Pack as bytecode payload with loadstring loader'
  );
  s = s.replace(
    "    else if (a === '--no-wrap') opts.wrap = false;",
    "    else if (a === '--no-wrap') opts.wrap = false;\n    else if (a === '--packer') opts.usePacker = true;"
  );
  fs.writeFileSync('src/index.ts', s);
  console.log('patched index');
} else {
  console.log('already patched');
}
