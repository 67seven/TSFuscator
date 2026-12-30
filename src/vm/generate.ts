import type { Chunk } from '../opcodes/chunk.js';
import { serializeChunk } from '../opcodes/serialize.js';
import { lzwEncode } from '../encryption/lzw.js';
import { compressedToString } from '../encryption/base36.js';
import { IsUsed } from './isused.js';
import { GenerateMutations, FoldMutations, OpMutated } from './mutation.js';
import { GenerateSuperOperators, FoldAdditionalSuperOperators, OpSuperOperator } from './superop.js';
import { buildDispatchTree } from './dispatch.js';
import { allVOpcodes } from './vop/index.js';
import type { VOpcode, VMContext } from './vopcode.js';
import { minifyLua } from '../minify.js';

export interface VMSettings {
  Mutate: boolean;
  SuperOperators: boolean;
  BytecodeCompress: boolean;
  XOR_KEY: number[];
  seed?: number;
}

export function GenerateVM(chunk: Chunk, settings: VMSettings): string {
  const ctx: VMContext = {
    InstructionMapping: new Map(),
    VOpcodeList: [],
    ChunkSteps: [],
    BytecodeCompress: settings.BytecodeCompress,
    Mutate: settings.Mutate,
    SuperOperators: settings.SuperOperators,
    XOR_KEY: settings.XOR_KEY,
    seed: settings.seed ?? 0,
  };

  // 1. Collect all vopcodes, filter to used
  let usedVops: VOpcode[] = [];
  for (const vop of allVOpcodes()) {
    if (IsUsed(chunk, vop, ctx)) usedVops.push(vop);
  }

  // 2. Mutations
  if (settings.Mutate) {
    const mutated: OpMutated[] = [];
    for (const v of usedVops) {
      mutated.push(...GenerateMutations(v));
    }
    const usedMut = new Set<OpMutated>();
    FoldMutations(chunk, mutated, usedMut);
    usedVops = [...usedVops, ...usedMut];
  }

  // 3. Super-operators
  const usedSuper = new Set<OpSuperOperator>();
  if (settings.SuperOperators) {
    const mega = GenerateSuperOperators(chunk, 60, 80);
    FoldAdditionalSuperOperators(chunk, mega, usedSuper);
    const mini = GenerateSuperOperators(chunk, 5, 10);
    FoldAdditionalSuperOperators(chunk, mini, usedSuper);
    usedVops = [...usedVops, ...usedSuper];
  }

  // 4. Shuffle and assign VIndex
  for (let i = usedVops.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [usedVops[i], usedVops[j]] = [usedVops[j], usedVops[i]];
  }
  usedVops.forEach((v, i) => v.VIndex = i);
  ctx.VOpcodeList = usedVops;

  // 5. Serialize bytecode
  const rawBytes = serializeChunk(chunk);
  let payloadStr: string;
  if (settings.BytecodeCompress) {
    const codes = lzwEncode(rawBytes);
    payloadStr = compressedToString(codes);
  } else {
    payloadStr = rawBytes.map(b => '\\' + b.toString().padStart(3, '0')).join('');
  }

  // 6. Build the VM Lua string
  const dispatchTree = buildDispatchTree(ctx);

  const vm = buildVMRuntime(payloadStr, settings, dispatchTree);
  return `do return(function(...)do local b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s,t,u,v,w,x,y,z end ${vm} end)(...) end`;
}

function buildVMRuntime(payloadStr: string, settings: VMSettings, dispatchTree: string): string {
  const loadPart = settings.BytecodeCompress
    ? `local data = _loadPayload(${JSON.stringify(payloadStr)})`
    : `local data = "${payloadStr}"`;

  return `
local _sb=string.byte
local _sc=string.char
local _ts=string.sub
local _tc=table.concat
local function _loadPayload(p)
  local codes, i = {}, 1
  local function b36(c)
    local b = _sb(c)
    if b >= 48 and b <= 57 then return b - 48 end
    if b >= 65 and b <= 90 then return b - 55 end
    return 0
  end
  while i <= #p do
    local lc = b36(_ts(p, i, i)); i = i + 1
    local v = 0
    for j = 1, lc do v = v * 36 + b36(_ts(p, i, i)); i = i + 1 end
    codes[#codes + 1] = v
  end
  local dict = {}
  for n = 0, 255 do dict[n] = _sc(n) end
  local nx, prev = 256, nil
  local out = {}
  for _, c in ipairs(codes) do
    local e = dict[c]
    if not e then
      if prev and c == nx then e = prev .. _ts(prev, 1, 1) else return "" end
    end
    out[#out + 1] = e
    if prev then dict[nx] = prev .. _ts(e, 1, 1); nx = nx + 1 end
    prev = e
  end
  return _tc(out)
end
local function _deserialize(raw)
  local b, i = raw, 1
  local function u16() local v = _sb(b,i) + _sb(b,i+1)*256; i = i + 2; return v end
  local function u32() local v = _sb(b,i) + _sb(b,i+1)*256 + _sb(b,i+2)*65536 + _sb(b,i+3)*16777216; i = i + 4; return v end
  local function readProto()
    assert(_sb(b,i) == 255, "bad marker"); i = i + 1
    local P = { numParams = _sb(b,i), isVararg = _sb(b,i+1) == 1, maxStack = _sb(b,i+2) }
    i = i + 3
    local nCode = u32()
    P.code = {}
    for j = 1, nCode do
      local op = _sb(b,i); local a = _sb(b,i+1); local bb = _sb(b,i+2); local c = _sb(b,i+3)
      i = i + 4
      local bx = u16()
      P.code[j] = { op, a, bb, c, bx }
    end
    local nConst = u32()
    P.constants = {}
    for j = 1, nConst do
      local kind = _sb(b,i); i = i + 1
      if kind == 0 then P.constants[j] = nil
      elseif kind == 1 then P.constants[j] = _sb(b,i) ~= 0; i = i + 1
      elseif kind == 2 then
        local bytes = {}
        for k = 0, 7 do bytes[k+1] = _sb(b, i+k) end
        i = i + 8
        local sign = (bytes[8] >= 128) and -1 or 1
        local exp = (bytes[8] % 128) * 16 + math.floor(bytes[7] / 16)
        local mant = (bytes[7] % 16) * 281474976710656
        for k = 6, 1, -1 do mant = mant + bytes[k] * (256 ^ (k-1)) end
        if exp == 0 then P.constants[j] = 0
        elseif exp == 2047 then P.constants[j] = sign * math.huge
        else P.constants[j] = sign * (1 + mant / 4503599627370496) * 2 ^ (exp - 1023) end
      elseif kind == 3 then
        local len = u32()
        local s = ""
        for k = 1, len do s = s .. _sc(_sb(b,i)); i = i + 1 end
        P.constants[j] = s
      end
    end
    local nUp = u32()
    P.upvals = {}
    for j = 1, nUp do
      P.upvals[j] = { instack = _sb(b,i) == 1, index = _sb(b,i+1) }
      i = i + 2
    end
    local nFn = u32()
    P.functions = {}
    for j = 1, nFn do P.functions[j] = readProto() end
    return P
  end
  return readProto()
end
local function _run(P, upvals, ...)
  local R = {}
  local args = {...}
  for i = 1, P.numParams do R[i] = args[i] end
  local K = P.constants
  local U = upvals or {}
  local G = _G
  local pc = 1
  while pc <= #P.code do
    local I = P.code[pc]
    local Enum = I[1]
    local OP_A = I[2]
    local OP_B = I[3]
    local OP_C = I[4]
    local OP_Bx = I[5]
    ${dispatchTree}
    pc = pc + 1
  end
end
${loadPart}
local P = _deserialize(data)
_run(P, {})
`;
}
function minifyLua(src: string): string {
  const out: string[] = [];
  let i = 0;
  const n = src.length;
  let lastChar = '';
  let sawWhitespace = false;

  const isIdentChar = (c: string): boolean => /[A-Za-z0-9_]/.test(c);

  const needsSpace = (prev: string, next: string): boolean => {
    if (!prev || !next) return false;
    if (isIdentChar(prev) && isIdentChar(next)) return true;
    if (prev === '.' && next === '.') return true;
    if (prev === '-' && next === '-') return true;
    if (prev === '[' && (next === '[' || next === '=')) return true;
    if (prev === '=' && next === ']') return true;
    if (/[0-9]/.test(prev) && next === '.') return true;
    return false;
  };

  const push = (ch: string): void => {
    if (sawWhitespace && needsSpace(lastChar, ch)) out.push(' ');
    out.push(ch);
    lastChar = ch;
    sawWhitespace = false;
  };

  while (i < n) {
    const c = src[i];

    // Long comment --[[ ... ]]
    if (c === '-' && src[i+1] === '-' && src[i+2] === '[') {
      let eq = 0, j = i + 3;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        const close = ']' + '='.repeat(eq) + ']';
        const end = src.indexOf(close, j + 1);
        i = end >= 0 ? end + close.length : n;
        continue;
      }
    }

    // Line comment -- ... \n
    if (c === '-' && src[i+1] === '-') {
      let j = i + 2;
      while (j < n && src[j] !== '\n') j++;
      i = j;
      continue;
    }

    // Short string
    if (c === '"' || c === "'") {
      const quote = c;
      push(c); i++;
      while (i < n) {
        const ch = src[i];
        if (ch === '\\' && i + 1 < n) {
          push(ch); push(src[i+1]);
          i += 2;
          continue;
        }
        push(ch); i++;
        if (ch === quote) break;
      }
      continue;
    }

    // Long string [[ ... ]]
    if (c === '[' && (src[i+1] === '[' || src[i+1] === '=')) {
      let eq = 0, j = i + 1;
      while (src[j] === '=') { eq++; j++; }
      if (src[j] === '[') {
        const close = ']' + '='.repeat(eq) + ']';
        const end = src.indexOf(close, j + 1);
        if (end >= 0) {
          const chunk = src.slice(i, end + close.length);
          for (const ch of chunk) push(ch);
          i = end + close.length;
          continue;
        }
      }
    }

    // Whitespace — flag only, don't emit
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      sawWhitespace = true;
      i++;
      continue;
    }

    push(c);
    i++;
  }

  return out.join('');
}
