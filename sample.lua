local M = {}
local function clamp(n, lo, hi)
  if n < lo then return lo end
  if n > hi then return hi end
  return n
end
function M.new_player(name, hp)
  local p = { name = name, hp = clamp(hp or 100, 0, 999), items = {} }
  function p:add_item(item, count)
    count = count or 1
    for i = 1, count do
      p.items[#p.items + 1] = item
    end
  end
  return p
end
local p = M.new_player("Hero", 80)
p:add_item("sword", 1)
p:add_item("potion", 3)
print(p.name, p.hp, #p.items, p.items[1])
