-- OSRM's own car profile, plus one thing it doesn't tell apart: whether a road is paved.
-- Every unpaved way gets the class "unpaved", which routes report and requests can exclude

-- (exclude=unpaved). See docs/guides/roads.md.
package.path = '/opt/?.lua;' .. package.path
Set = require('lib/set')
Sequence = require('lib/sequence')
local car = dofile('/opt/car.lua')

local UNPAVED = Set {
  'unpaved', 'gravel', 'fine_gravel', 'compacted', 'dirt', 'earth', 'ground', 'grass', 'mud',
  'sand', 'pebblestone', 'rock', 'stone', 'clay', 'salt', 'dirt/sand', 'ripio', 'tierra'
}
-- Minor roads nobody described: in Argentina, most of them are dirt.
local PROBABLY_UNPAVED = Set { 'track', 'unclassified' }

local setup, process_way = car.setup, car.process_way

function car.setup()
  local profile = setup()
  profile.classes = Sequence { 'toll', 'motorway', 'ferry', 'restricted', 'tunnel', 'unpaved' }
  -- The default, 0.8 of the limit, comes out slower than what Argentine sources give for
  -- long drives; see the guide for the comparison.
  profile.speed_reduction = 0.86
  return profile
end

function car.process_way(profile, way, result, relations)
  process_way(profile, way, result, relations)
  local surface = way:get_value_by_key('surface')
  local unpaved
  if surface then
    unpaved = UNPAVED[surface]
  else
    unpaved = PROBABLY_UNPAVED[way:get_value_by_key('highway') or '']
  end
  if unpaved then
    result.forward_classes['unpaved'] = true
    result.backward_classes['unpaved'] = true
    if PREFER_PAVED then
      if result.forward_rate then result.forward_rate = result.forward_rate / 10 end
      if result.backward_rate then result.backward_rate = result.backward_rate / 10 end
    end
  end
end

return car
