# How much of everything

`quantities(house)` says what a house needs: floors, walls, ceilings and roofs in square metres by surface, skirting in metres, openings and pieces with how many there are.
It is worked out when somebody asks and never kept in the house, so it can't be wrong after a change. It only reads.

```js
import assert from 'node:assert/strict'
import { quantities, roomArea } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const house = exampleHouse()
const all = quantities(house)

// How much of one floor there is in the whole house.
const [floor] = house.floors
const [room] = floor.rooms
assert.ok(Math.abs(all.floors[room.floor] - roomArea(house, floor, room)) < 0.01)

// The same for one room, and the windows by size.
const { walls, ceiling, skirting } = all.rooms.find(({ id }) => id === room.id)
assert.ok(walls[room.walls] > ceiling && skirting > 10)
const windows = all.openings.filter(({ type }) => type === 'window')
assert.ok(windows.every(({ width, height, count, ids }) => width > 0 && height > 0 && count === ids.length))

// Prices are the host's: the house has none.
const PRICES = { [room.floor]: 45 }
const cost = Object.entries(all.floors).reduce((sum, [surface, area]) => sum + area * (PRICES[surface] ?? 0), 0)
assert.ok(cost > 0)
```

| Field | What is in it |
| --- | --- |
| `floors`, `walls` | of all rooms, by surface as the house names it: `{ "parquet": 46.06, "tiles:#d8d2c4": 11.97 }`. A balcony has a floor only |
| `ceiling`, `sloped` | all ceilings, along the slope under a roof; `sloped` is what of that isn't level |
| `skirting` | metres along the walls, not across doors and passages and not where the stairs come up |
| `outside.walls` | outer walls by surface, gables and the edges of the storeys included |
| `outside.roofs` | roofs by surface along the slope, with what they stand out over the walls |
| `openings` | `{ type, width, height, arch, round, exterior, count, ids }`, one for each size. Skylights are there too, `width` along the ridge and `height` up the slope |
| `pieces` | `{ type, from, name, count, ids }`: by the type of the catalog, by file (`from`) for those that have one, by name for other designed ones. Everything that is placed, trees and sockets as well |
| `rooms` | `{ id, name, storey }` with the first five fields for each room |

**A written house or a filled one.** Things and colors of rooms that furnish themselves are only in the filled one, `(await fillProps(house, files)).house`. The areas are otherwise the same in both.

**Exact**, as the house is drawn: both sides of a wall by themselves, each with the surface of its room; walls that end at a roof; arches; where a wall meets another one; roofs that run into each other.
Floors are from wall to wall as `roomArea` has them. The sums are of the exact values, so they may differ by a cent or two from those of the rounded ones.

**Estimated or left out**:

- A skylight counts for the room its middle is in, and as wholly in the slope or wholly in the ceiling there.
- A skirting board is measured 5 to 10 cm above the floor: a sill lower than that is a door.
- Where neither a storey nor a roof is above a room its ceiling counts as level.
- Not in it: the linings of doors, windows and skylights, floors under doors, steps and railings, ridge tiles and gutters, walls that face no room, the base of stone below the ground floor, what of outer walls is below the ground or
  under the roof of a lower part, the building around a flat, and ways and terraces of the garden.
- It is net: what is cut off or broken comes on top, as people who lay floors reckon some 10 %.

In programs of an agent it is `quantities()`, with a [guide](../README.md#an-agent-works-on-it) of the same name.
