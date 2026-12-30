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
| `pieces` | `{ type, from, name, product, mass, count, ids }`: by [product](#products) for those that have one, else by the type of the catalog, by file (`from`), or by name for other designed ones. Everything that is placed, trees and sockets as well. What stands on a piece as a part of it isn't counted by itself. `mass` is `{ kg, by }` for all of them [together](#what-things-weigh) |
| `mass` | of all pieces, without the house itself: `{ kg, guess, missing }`. `guess` is what of `kg` is only guessed, `missing` has the ids of those that aren't in it |
| `rooms` | `{ id, name, storey }` with the first five fields for each room |

**A written house or a filled one.** Things and colors of rooms that furnish themselves are only in the filled one, `(await fillProps(house, files)).house`, and so is what the file of a piece says of itself: its `product`, its `mass`, its parts and its type in the catalog.
The areas are otherwise the same in both.

**Exact**, as the house is drawn: both sides of a wall by themselves, each with the surface of its room; walls that end at a roof; arches; where a wall meets another one; roofs that run into each other.
Floors are from wall to wall as `roomArea` has them. The sums are of the exact values, so they may differ by a cent or two from those of the rounded ones.

**Estimated or left out**:

- Over a level ceiling a skylight takes as much of it as it covers seen from above.
- A skirting board is measured 5 to 10 cm above the floor: a sill lower than that is a door.
- Where neither a storey nor a roof is above a room its ceiling counts as level.
- Not in it: the linings of doors, windows and skylights, floors under doors, steps and railings, ridge tiles, gutters, chimneys and solar panels, walls that face no room, the base of stone below the ground floor, what of outer walls is below the ground or
  under the roof of a lower part, the building around a flat, and ways and terraces of the garden.
- It is net: what is cut off or broken comes on top, as people who lay floors reckon some 10 %.

In programs of an agent it is `quantities()`, with a [guide](../README.md#an-agent-works-on-it) of the same name.

## Products

`product` says which thing of a shop a piece is, in the words of [schema.org](https://schema.org/Product). At least one of the fields:

```js
import assert from 'node:assert/strict'
import { applyOps, quantities } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const product = { brand: 'Acme', name: 'Fjord', mpn: 'FJ-2', gtin: '4006381333931', url: 'https://example.com/fjord' }
const chair = { type: 'chair', product, place: { room: 'room' } }
const { house } = applyOps(exampleHouse(), [
  { op: 'add', to: 'objects', item: { ...chair, id: 'chair-a' } },
  { op: 'add', to: 'objects', item: { ...chair, id: 'chair-b' } },
])
const chairs = quantities(house).pieces.find((one) => one.product?.gtin === product.gtin)
assert.equal(chairs.count, 2)

// One digit wrong, and the last one tells.
const typo = { op: 'set', id: 'chair-a', product: { gtin: '4006381333932' } }
assert.throws(() => applyOps(house, [typo]), /last digit would have to be 1/)
```

- `brand` and `name`; `mpn`, the number the maker gives it; `gtin`, the number below the barcode (EAN, UPC), a text of 8, 12, 13 or 14 digits; `url`, a page about it, `https` or `http`.
- **At a thing** of the house: `set("sofa", { product })` in a program, `product: null` takes it away. Another type or another file is another product, so it goes with these.
- **In the file of a piece**: `product` in its [`meta`](programs.md#what-a-file-says-about-itself) counts for every thing from this file. What the thing says itself wins. It is one for the whole file, whatever the options:
  a color or a size with a number of its own needs `product` at the thing. One that can't be right is a warning, as all in `meta`, and doesn't count.
- **Two are the same product** by `gtin`, else by `brand` and `mpn`, else when all fields are alike.
- There is no price in the house. It is a table of the host, by `gtin`, `mpn`, type or surface, multiplied by what is counted here.

## What things weigh

`massOf(object)` gives the kilograms of a thing, how they are known and where its middle of gravity is: for what a shelf or a floor carries, and how a thing tips in a film.

```js
import assert from 'node:assert/strict'
import { massOf, quantities } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const top = { shape: 'box', size: [1.2, 0.7, 0.03], at: [0, 0, 0.7], surface: 'wood' }
// Lacquer says nothing of what is below it.
const legs = { shape: 'box', size: [0.05, 0.05, 0.7], at: [0.55, 0.3, 0], mirror: 'xy', surface: 'lacquer:#333', material: 'oak' }
const table = { type: 'custom', parts: [top, legs] }
const { kg, by, center } = massOf(table)
// 1.2 x 0.7 x 0.03 m of wood with 650 kg/m³, and four legs of 0.05 x 0.05 x 0.7 m of oak with 700
assert.deepEqual([kg, by], [21.28, 'parts'])
assert.ok(center[2] > 0.6)

// What was weighed goes first, and what is not made of parts is guessed.
assert.equal(massOf({ ...table, mass: 19 }).by, 'stated')
assert.deepEqual(massOf({ type: 'sofa' }), { kg: 75, by: 'guess' })

const { mass } = quantities(exampleHouse())
assert.ok(mass.guess <= mass.kg && mass.missing.includes('tree'))
```

It takes the first of these that is known, and `by` says which:

1. **`stated`**: `mass` at the thing, `set("sofa", { mass: 62 })` in a program, or in the [`meta`](programs.md#what-a-file-says-about-itself) of its file, there one number whatever the options. Another type or another file takes it away, as with a product.
2. **`parts`**: worked out from the volume of its parts and what they are made of, when at least nine tenths of it are known so.
3. **`guess`**: what such a type of the catalog usually weighs, in proportion to its size, empty but for the books in a shelf. A designed piece has the type of its `as`. Without a type it is from the parts, with assumptions.

Else it is undefined: trees and what else grows, parts of bare colors, a piece whose file wasn't read.

**What a part is made of** its surface says where that is a material: `wood`, `planks`, `stone`, `glass`, `metal`, `ceramic`, whatever the tint. A color, `plaster`, `lacquer`, `gold`, cloth and a picture are only a skin. There the part says
it with `material`, a word from the list in [parts](parts.md#fields): `oak`, `steel`, `plastic`, `foam`, `upholstery` (frame, springs and foam together), `paper`. It changes nothing one sees, and wins over the surface. `DENSITY` has the kilograms per cubic metre.
A `cushion` of cloth is stuffed with foam, and so is a `sheet` thicker than a centimetre; a thinner one is the cloth itself.

**Exact** is the volume, as the parts are drawn: with cuts, holes, copies, hollow bodies, and stretched by `size`. Round things have 24 to 28 sides, which is up to 2 % less; rods are reckoned as round.

**Estimated**:

- **Densities** are those of dry, usual stuff: woods differ by a fifth among themselves.
- **What is drawn as a block is hollow in life**: a cupboard, a fridge, a leg of steel tube. So wood counts at most as boards of 2.5 cm all around, sheet metal as 1.5 mm, iron 5 mm, glass 4 mm, ceramic 8 mm. What is up to twice as thick is solid; when more than a tenth rests on this, it is a `guess`. Something heavy and solid, such as a dumbbell or
  a log, needs its `mass`, at the thing or at the part, there with all its copies.
- **Parts that overlap** count twice there. In the furniture that comes along that is up to 4 %, with trays set into each other 8.
- Up to a fifth of the volume may say no material: it is taken to be as the rest, and the answer is a `guess`.
- `center` is that of the parts, `[right, back, up]` from the origin of the thing, before it is turned, with doors shut. What is guessed by type has none, unless its parts say it.
- What the file of a piece puts on it keeps the mass that its own file states.
- What stands on a thing has its own mass; what is a part of it is in it, also water in a trough.

## How free a room is

Two numbers for a furnished room. They say how much room there is, not whether the room is good:

- `freeFloor(house, room)`: the share of its floor on which nothing stands that one walks around, from 0 to 1.
- `emptySpot(house, room)`: metres across the largest circle on its floor that touches no wall, no opening of stairs and no thing, wherever in the room it is. It is looked for at points 10 cm apart.

The floor is that of `roomArea`: from wall to wall, without the opening where stairs come up from below. A wall that ends in the room is no floor either, by all it covers, also under a door in it; the walls around the room are outside of it anyway.

What takes floor is a thing that stands on it, more than 12 cm high and 24 cm across. It counts where it stands and not where its middle is: one that reaches in from the next room or from a door takes room here, too. Stairs take theirs on the storey they start from.
What takes none: a rug, a lamp on a table, a lamp at the ceiling however low it hangs, and what hangs on a wall 30 cm or more above the floor, such as a picture or a wall cupboard. Nobody stands under a wall cupboard, but the floor there is free: these are numbers of the floor, not of the ways through the room.

Both take the filled house, `(await fillProps(house, files)).house`: a room that still names its file has none of its things there, and a piece without its parts has no size. Either is a `RangeError` that says so.
So is a room whose file failed and put nothing there, as its number would be that of an empty room: the error has what was wrong with the file. A file that ran and found no room for any of its things has an empty room, and that is measured.

**Two more measures read any house**, written or filled:

- `roomWindows(house, room)`: the compass sides this room has exterior windows or glass doors to.
- `roomThrough(house, room)`: the ids of the rooms one has to walk through from the hall or landing of that floor to reach this room, or `undefined` when unreachable (`null` on `house.rooms` / `house.get(id)`).

**In a program of an agent**, `mark()` saves the house and all state of the program, `back(mark)` puts everything back to it, and `furnish(ids?)` furnishes the named room(s) (or all rooms with `from`) right now where the host hands in `props`. `freeFloor(room)`, `emptySpot(room)`, `house.text(room)`, `problems(room)` and `house.get(room)` (`size`, `windows`, `through`) then read the house as it stands — whether for one room or after any combination of edits (`guide("rooms")` has examples). Setting one seed after the other without `furnish()` doesn't do: a room is furnished once the program has run, so whatever it reads in between is not of that seed.

A copy of the filled house, from `structuredClone` or sent to a worker, no longer knows that it was filled: there a room that furnishes itself is known by its things. So the copy of a room that its file left empty is refused as one that nobody furnished, whether the file failed or not. Measure the house that `fillProps` gave, or send the numbers.
