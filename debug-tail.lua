
local P = _deserialize(data)
print("=== DESERIALIZED ===")
print("numParams:", P.numParams)
print("isVararg:", P.isVararg)
print("maxStack:", P.maxStack)
print("code length:", #P.code)
print("constants:", #P.constants)
for i, ins in ipairs(P.code) do
  print(string.format("ins[%d]: op=%s a=%s b=%s c=%s bx=%s", i, tostring(ins[1]), tostring(ins[2]), tostring(ins[3]), tostring(ins[4]), tostring(ins[5])))
end
for i, k in ipairs(P.constants) do
  print("const[" .. i .. "]:", type(k), tostring(k))
end

