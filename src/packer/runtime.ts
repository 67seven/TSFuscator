/**
 * Generates the Lua-side loader that:
 * 1. Resolves stdlib functions to short local aliases (shuffled, branch-obfuscated)
 * 2. Defines the LZW+base36 decoder
 * 3. Loads the payload as Lua 5.1 bytecode and executes it
 *
 * The loader is passed the payload as its first argument (`...`),
 * matching the pattern: `(function(p) ... end)('<payload>')`
 */

export interface RuntimeOptions {
  /** Names of the local aliases to use. Picked fresh per build. */
  aliases: {
    byte: string;
    char: string;
    sub: string;
    concat: string;
    insert: string;
    ldexp: string;
    getfenv: string;
    setmeta: string;
    select: string;
    unpack: string;
    tonumber: string;
    loadstr: string;
    type: string;
    table: string;
  };
  /** Function name for the LZW decoder. */
  decoderName: string;
  /** Function name for the base36 code reader (inner of decoder). */
  readerName: string;
  /** Seed for shuffled branch conditions. */
  seed: number;
}

/**
 * Build the alias-resolution block: a for-loop with shuffled conditions
 * that assigns each stdlib function to its local alias.
 *
 * Runtime effect: every alias gets assigned its stdlib function.
 * Textual effect: a reader can't easily tell which branch maps which.
 */
function buildAliasBlock(a: RuntimeOptions['aliases'], seed: number): string {
  const items: [string, string][] = [
    [a.byte, 'string.byte'],
    [a.char, 'string.char'],
    [a.sub, 'string.sub'],
    [a.concat, 'table.concat'],
    [a.insert, 'table.insert'],
    [a.ldexp, 'math.ldexp'],
    [a.getfenv, 'getfenv or function()return _ENV end'],
    [a.setmeta, 'setmetatable'],
    [a.select, 'select'],
    [a.unpack, 'unpack or table.unpack'],
    [a.tonumber, 'tonumber'],
    [a.loadstr, 'loadstring'],
    [a.type, 'type'],
    [a.table, 'table'],
  ];

  // Assign each item a random index (unique) for shuffled branch conditions
  let x = seed;
  const rand = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x; };
  const indices = new Set<number>();
  const order: number[] = [];
  while (order.length < items.length) {
    const n = rand() % 1000;
    if (!indices.has(n)) { indices.add(n); order.push(n); }
  }
  const maxIdx = Math.max(...order);

  // Build shuffled if/elseif
  const loopVar = `_${maxIdx + 1}`;
  const branches = items.map(([name, stdlib], i) => {
    const kw = i === 0 ? 'if' : 'elseif';
    return `${kw} ${loopVar}==${order[i]} then ${name}=${stdlib}`;
  }).join(' ');
  return `for ${loopVar}=0,${maxIdx} do ${branches} end end`;
}

export function buildPackerRuntime(opts: RuntimeOptions): string {
  const a = opts.aliases;
  const d = opts.decoderName;
  const r = opts.readerName;

  // The decoder function (LZW + base36 length-prefixed codes)
  // Uses aliases: a.byte, a.char, a.sub, a.concat, a.tonumber
  const decoder = `local function ${d}(s)
  local l,n,c=${JSON.stringify('')},${JSON.stringify('')},{}
  local o=256
  local i={}
  for e=0,o-1 do i[e]=${a.char}(e) end
  local e=1
  local function ${r}()
    local l=${a.tonumber}(${a.sub}(s,e,e),36)
    e=e+1
    local n=${a.tonumber}(${a.sub}(s,e,e+l-1),36)
    e=e+l
    return n
  end
  l=${a.char}(${r}())
  c[1]=l
  while e<#s do
    local e=${r}()
    if i[e] then n=i[e] else n=l..${a.sub}(l,1,1) end
    i[o]=l..${a.sub}(n,1,1)
    c[#c+1],l,o=n,n,o+1
  end
  return ${a.concat}(c)
end`;

  // Load and run: decode payload from arg, loadstring it, call it
  const runner = `local f=${a.loadstr}(${d}(...))
if ${a.type}(f)==${JSON.stringify('function')} then return f() end`;

  return [
    buildAliasBlock(a, opts.seed),
    decoder,
    runner,
  ].join(' ');
}
