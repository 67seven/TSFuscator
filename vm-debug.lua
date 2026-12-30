do return(function(...)do local b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q,r,s,t,u,v,w,x,y,z end 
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
    if I[1]<=2 then if I[1]<=0 then do local sub=P.functions[I[5]+1]local ups={}for i=1,#sub.upvals do local u=sub.upvals[i]if u.instack then ups[i]=R[u.index+1]else ups[i]=U[u.index+1]end end R[I[2]]=function(...) return _run(sub, ups, ...) end end else if I[1]==1 then R[I[2]]=G[K[I[5]]] else do local f=R[I[2]]local args={}for i=1,I[3]-1 do args[i]=R[I[2]+i]end local results={f(unpack(args))}for i=1,I[4]-1 do R[I[2]+i-1]=results[i]end end end end else if I[1]<=4 then if I[1]==3 then R[I[2]]=R[I[3]] else R[I[2]]=K[I[5]] end else if I[1]==5 then R[I[2]]=R[I[3]]+R[I[4]] else do local out={}for i=0,I[3]-2 do out[#out+1]=R[I[2]+i]end return unpack(out) end end end end
    pc = pc + 1
  end
end
local data = _loadPayload("27310111A1A1027927527A275132791110131527G27914162791210141727927E12151327P27H141527A1227X27Y27X27E27927N27K27H27A27I27A23423622X23223827Y27C21021S28K27A21S21S27C28A27327P1828127T1428A27I28K27W28028827X27A28927C29929A")
local P = _deserialize(data)
print("=== MAIN ===")
print("numParams:", P.numParams, "isVararg:", P.isVararg, "maxStack:", P.maxStack)
print("code:", #P.code, "constants:", #P.constants, "functions:", #P.functions)
for i, ins in ipairs(P.code) do
  print(string.format("main[%d]: op=%s a=%s b=%s c=%s bx=%s", i, ins[1], ins[2], ins[3], ins[4], ins[5]))
end
for i, k in ipairs(P.constants) do
  print(string.format("const[%d]: %s %s", i, type(k), tostring(k)))
end
for fi, fn in ipairs(P.functions) do
  print("=== FN[" .. fi .. "] ===")
  print("numParams:", fn.numParams, "isVararg:", fn.isVararg, "maxStack:", fn.maxStack)
  print("code:", #fn.code, "constants:", #fn.constants, "upvals:", #fn.upvals)
  for i, ins in ipairs(fn.code) do
    print(string.format("  [%d]: op=%s a=%s b=%s c=%s bx=%s", i, ins[1], ins[2], ins[3], ins[4], ins[5]))
  end
  for i, k in ipairs(fn.constants) do
    print(string.format("  const[%d]: %s %s", i, type(k), tostring(k)))
  end
end
end)(...) end
