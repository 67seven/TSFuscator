import { Parser } from './parser.js';
import { Generator } from './generator.js';
import { encryptStringsPass, StringEncryptor } from './encryption/strings.js';
import { encodeNumbersPass } from './encryption/numbers.js';
import { renameLocalsPass } from './renaming/index.js';
import { wrapPass, type DecoyStyle } from './wrap/index.js';

export interface ObfuscatorOptions {
  renameLocals?: boolean;
  encryptStrings?: boolean;
  encodeNumbers?: boolean;
  minify?: boolean;
  wrap?: boolean;
  decoy?: DecoyStyle;
  seed?: number;
}

export function obfuscate(source: string, opts: ObfuscatorOptions = {}): string {
  const {
    renameLocals = true,
    encryptStrings = true,
    encodeNumbers = true,
    minify = true,
    wrap = true,
    decoy = 'alpha',
    seed,
  } = opts;

  const ast = new Parser(source).parse();

  if (renameLocals) renameLocalsPass(ast, source);

  let key: number[] | null = null;
  if (encryptStrings) {
    const enc = new StringEncryptor(seed);
    enc.encryptBlock(ast);
    key = enc.key;
  }
  if (encodeNumbers) encodeNumbersPass(ast);

  const gen = new Generator({ minify });
  const body = gen.generate(ast);
  const runtime = key ? buildRuntime(key) : '';
  const wrapped = `return(function(...)${runtime} ${body}end)(...)`;

  if (!wrap) return minify ? wrapped : wrapped + '\n';
  return wrapPass(wrapped, { minify, decoy });
}

// The __D decoder that handles XOR + optional LZW. Pure Lua 5.1 (no bitwise ops).
function buildRuntime(key: number[]): string {
  const K = '{' + key.join(',') + '}';
  const parts: string[] = [];
  parts.push(`local function __D(s,l)`);
  parts.push(`local K=${K}`);
  parts.push(`local function bx(a,b)local r,p=0,1 while a>0 or b>0 do local x,y=a%2,b%2 if x~=y then r=r+p end a=(a-x)/2 b=(b-y)/2 p=p*2 end return r end`);
  parts.push(`local n,kl=#s,#K local d={}`);
  parts.push(`for i=1,n do d[i]=string.char(bx(s:byte(i),K[(i-1)%kl+1]))end`);
  parts.push(`d=table.concat(d)`);
  parts.push(`if l==0 then return d end`);
  parts.push(`local D,N={},256 for i=0,255 do D[i]=string.char(i)end`);
  parts.push(`local o,p={},nil`);
  parts.push(`for i=1,#d,2 do`);
  parts.push(`local c=d:byte(i)*256+d:byte(i+1)`);
  parts.push(`local e if D[c]then e=D[c]elseif p and c==N then e=p..p:sub(1,1)else return"" end`);
  parts.push(`o[#o+1]=e if p then D[N]=p..e:sub(1,1)N=N+1 end p=e`);
  parts.push(`end return table.concat(o)`);
  parts.push(`end`);
  return parts.join(' ');
}
