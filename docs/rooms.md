# Rooms that furnish themselves

`"from": "living"` on a room is enough: it is furnished to fit its doors, its windows and its size.

```json
{ "id": "living", "name": "Living room", "outline": [[0, 0], [5, 0], [5, 4.2], [0, 4.2]], "floor": "planks", "walls": "#f2eee6",
  "from": "living", "seed": 3, "options": { "seats": 5, "corner": "reading" } }
```

- **`from`** is a file, `"cosy.room.ts"`, or a kind that comes along, see [below](#standard-rooms). A look may name another file or another kind for it (`kinds`).
- **`seed`** gives another arrangement, other colors, other things. Without one it is the id of the room.
- **`options`** are those of the file, `look` colors what is in it, `changes` is what somebody has changed by hand.
- It goes around what stands there already: what a person puts into the room is in `objects`, and stays where it is.
- When a wall, a door, a window, the outline or something of the person's in the room changes, it is furnished anew.
- An object somebody wrote with the id `living.sofa` takes the place of the sofa the file makes: that one is left out, and a warning says so.

`fillProps(house, files)` does it, as for [pieces](props.md): the filled house has the things of the room among its `objects`, called `living.sofa`,
`living.chair-left`. The written house keeps the few lines above. `checkHouse(house, { files, props: of })` checks both, and what there was no
room for is a warning, what matters most first: `room "living": there was no room for desk, desk-chair`.

## Changing something by hand

`changes` of the room reach its things by their names, with the rules of [all changes](programs.md#changes-by-hand):

```json
"changes": { "chair-left": "none", "sofa": { "position": [2.4, 3.5], "options": { "width": 2.4 } } }
```

Nobody has to write that: `editWithProps`, or `applyOps` with `props`, takes `living.sofa` as an id like any other. What an op changes about it is in the `changes`
of the room afterwards, and `changed` has the id of the room. Nothing else in the room moves.

**When most of it is to be done by hand**, `settleRooms(house, files, { rooms: ['living'] })` writes the things down as `objects` of the house. The room
has no `from` any more, its things still name their files. `freezeHouse` does that, too, and puts the parts of all pieces in.

## The file

```ts
import type { Dice, OptionsOf, Place, Where } from 'formhouse/room'

export const options = {
  seats: { type: 'integer', minimum: 2, maximum: 4, default: 3 },
  fabric: { type: 'string', format: 'color', default: '#7a8f6a' },
} as const

export default function nook(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const [zone] = where.zones
  const sofa = (place: Place) => thing('sofa', { from: 'sofa', options: { width: 0.7 * set.seats }, place: { ...place, clear: 0.9 } })
  return {
    arrangements: zone.walls.map(({ place }) => [sofa(place)]),
    things: [
      thing('table', { from: 'coffeetable', place: { next_to: 'sofa', side: 'front', distance: 0.4 } }),
      thing('rug', { from: 'rug', extra: true, place: { beneath: 'table' } }),
      dice.chance('plant', 0.5) && thing('plant', { from: 'plant', extra: true, place: zone.corners }),
    ],
    look: { values: { fabric: set.fabric } },
  }
}
```

**`where`** is what it hears of the room:

- `name`, `high`, `area`; `doors` and `windows` with `id`, `width` and `at`; `things` that are there already, with `id`, `type`, `from`, `at`, `size`.
- `zones`: parts of the room for one group of furniture each, the largest first. A room of usual size is one; one longer than 6 m and an L have two or three.
  Each has a `rect`, a `size`, its `corners` as places, and its `walls`, the one with most room first. A wall has `side`, `length`, `place` (with the back to it),
  `free` (the longest stretch without a door or a window), `low` (the same, but below a window counts as free) and the ids of its `doors` and `windows`.

**`thing(name, { … })`** names something and says where it stands. Give back what it returns.

- `from` with `options` and `seed`, or a `type` of the catalog with `size`, `surface`, `accent`.
- `place`: [words](#places), or a list of them: the first place where nothing is in the way; with an empty one (a zone may have no corners) it is left out. `next_to: 'sofa'` means the one of this room; other names
  are ids of the house.
- `access: 'seat'` keeps a way to the seat even when it is narrower than 60 cm. `access: 'counter'` keeps a place for a customer in front and room to walk behind it.
  Where there are doors, at least one must be in front and visible past the walls and tall furniture. The check uses the walking grid and looks at 1.55 m.
  These wishes apply while furnishing the room, including when later things are placed. They do not become fields of the object.
- `extra: true`: when there is no room for it nobody hears of it.
- Names say what a thing is for, `chair-left`, so that changes find it with every seed.

**It gives back** `{ things?, arrangements?, look?, walls?, floor? }`:

- `arrangements`: up to 24 ways to furnish the room, the best one first; each gets the `things` as well. They are tried in this order until one has everything in it but
  extras. Else it is the one where least is missing, and what comes first in a list counts most.
- `look`: colors that go together. Any look of the house or the room is stronger, `options` of a thing are stronger still.
- `walls`, `floor`: surfaces in the place of those of the room.

Only small things have to be thought of there. For each thing a spot is looked for where it overlaps nothing, stands in no doorway and covers no window, and from which **one
still gets from every door to every other one and to all that is large**.

A run may take 3 s; it shares the 15 s of the house. `checkRoom(text, { house, room, options, seed, look, changes, files, read })` is for an editor of such files:
`{ problems, controls, house }`, in a room of usual size or in one of a given house. `roomOptions(text)` gives only the options.

### Areas of a hall

Call `roomAreas({ front: 3, back: 3.3, side: 2.25, aisle: 1.1, group: 2.5 })` before laying out groups. All five distances are positive metres. The long direction of the main rectangle runs between the two ends. A long rectangle that was split into two zones is joined again.

- `front` is the end nearer the first door, `back` the other end. Their depths shrink together to leave at least 32% of the length for the middle.
- `edges` has up to two strips of width `side`, the one with more windows first. An edge fits if there is still room across for a group of width `group` and an aisle. Each end and edge has a `rect`, a `place` against the wall, the `length` along it and the ids of its `windows`.
- `middle` has two rectangles separated by the aisle if two groups and the aisle fit across, otherwise one rectangle. `wings` holds the other zones, e.g. the other arm of an L. Pass `[...middle, ...wings]` to `roomGrid`. A table with `turn` from the areas lies across the hall.

The areas guide placement. Allow for the entire group including chairs. The usual checks still decide which things fit and keep the doors and seats reachable.

### Groups in rows

`roomGrid(rects, { width, depth, turn, forward, limit })` divides each rectangle into rows and columns. Include the aisle in the width and depth of one group. Each rectangle gets at least one group, even if it is smaller. If the total would exceed `limit`, the closest rows or columns are taken out and the others spread over the same space. Allow up to 80 things in all, including the chairs, lamps and anything else.

```ts
const cells = roomGrid(where.zones.map(zone => zone.rect), { width: 3, depth: 2.6, turn: 90, limit: 16 })
const tables = cells.map(({ place }, i) => thing('table-' + i, { from: 'table', place, extra: true }))
```

- `turn` is 0, 90, 180 or 270 degrees. It turns the grid and the things in it. `forward` moves the centres that many metres towards the front, e.g. half a desk depth for a pair of desks back to back. Both default to zero.
- Each cell has a `place` at its centre, the numbers `zone`, `column` and `row` from zero and the counts `columns` and `rows`. Columns count from west or south, rows from south or west. The usual checks still decide what fits.
- Give up to 24 rectangles and a `limit` from their count to 80 (the default).

## Places

All of this works for whoever furnishes by hand as well, in `place` of an op:

| | |
| --- | --- |
| `against: 'north'` | with its back to that wall, at the free spot nearest to its middle; `along` 0 to 1, `distance` from it |
| `under: window` | in front of it |
| `next_to: id`, `side`, `distance` | beside, in front of or behind something; `aside`: metres to the right of the middle |
| `on: id`, `above: id` | on something, on the wall over it; `aside` |
| `opposite: 'sofa'` | at the wall the sofa looks at, across from it |
| `around: 'table'` | at the next free seat of the table, looking at it: one chair after the other |
| `beneath: 'table'` or a list | flat under them, in their middle: a rug |
| `center: true`, or only the room | in the middle; a free spot near it |
| `within: [w, s, e, n]` | only in that part of the room |
| `facing: id` | the front looks there |
| `clear: 0.8` | metres that have to be free before it, or around it when it stands free |
| `turn: 5` | degrees more in the end |
| a list `[{ … }, { … }]` | the first one where it stands well |

**A group** of your own needs no word: `clear` keeps the space, and the others go by the first with `around`, `next_to` and `beneath`. For ready-made groups see [suites of furniture](#suites-of-furniture) below.

## Suites of furniture

Between a single piece and a whole room stands a **suite**: a named arrangement with its own distances, clearance and spare order. It is not the `group` field on an object (which marks parts of one building that may touch each other).

| Name | Pieces | Options | Full floor (default) | Minimum floor | Spared first → last |
| --- | --- | --- | --- | --- | --- |
| `seating` | Sofa, low table, armchairs, rug, floor lamp, side table with lamp | `seats` (2–7, default 4), `shape` (`oblong`, `round`), `tidy` (0–1) | 3.1 × 2.6 m | 2.3 × 2.36 m | side table & table lamp, floor lamp, rug, armchairs (last to first) |
| `dining` | Table, chairs around it, pendant lamp above, rug | `seats` (2–10, default 6; up to 6 round), `shape` (`oblong`, `round`), `tidy` (0–1) | 3.3 × 2.55 m | 2.0 × 2.05 m | rug, pendant lamp, extra chairs down to 2 |
| `sleeping` | Bed, bedside tables with lamps, rug | `beds` (`double`, `single`, `two`, default `double`), `width` (1.4–2.0, default 1.6) | 2.9 × 2.9 m | 2.1 × 2.7 m | rug, right nightstand & lamp, left nightstand & lamp (`two`: lamp only) |

**Floor needs and spare order:** `suiteInfo()` lists all suites with their default `size` and `minSize` (in metres, width × depth including space to sit down and walk past). `suiteInfo('dining', { seats: 8 })` returns the `options` schema, `size`, `minSize` and `spare` (the items dropped at each step and the floor size left). `STANDARD_SUITES` has the one-line descriptions.

**In a room file** (`*.room.ts`): `suiteInfo(name?, options?)` checks sizes and `suite(name, { place, options?, seed?, prefix? })` returns the `Thing[]` to put into `things` or `arrangements`. Without `prefix` each id starts with the suite name (`seating-sofa`, `dining-table`), so several suites in one room do not collide; `prefix: ''` keeps bare names. Without `seed` it follows the room's dice.

```ts
const { size } = suiteInfo('dining', { seats: 6 })
const [main] = where.zones
return {
  things: [
    suite('seating', { place: main.walls.map(({ place }) => place), options: { seats: 4 } }),
    main.size[0] >= size[0] && suite('dining', { place: { center: true, within: main.rect }, options: { seats: 6 } }),
  ],
}
```

**In an agent program or `*.house.ts`** (where pieces come from files): `suiteInfo(name?, options?)` reads the same sizes, and `addSuite(name, { place, options?, seed?, prefix? })` places the suite into the house as ordinary objects with ids of their own, moved and changed one by one afterwards. Place fields (`room`, `against`, `under`, `center`, `within`) also work at the top level. A list in `place` tries each in order and keeps the first where the core fits. Returns `{ ids, spared }`. When none fits, it throws with the metres short and changes nothing.

**From TypeScript:** `placeSuite(house, name, wish, { read, known, signal })` returns `{ fits: true, objects, ops, ids, spared }` or `{ fits: false, short, needed, available, reason }` without mutating the house. `suiteThings(name, wish)` returns the plain `Thing[]`.

## Standard rooms

| `from` | | Options |
| --- | --- | --- |
| `living` | A sofa, a low table and seats; a large one also has a corner to read, to work or to eat | `seats`, `corner`, `full`, `tidy`, `colors`, `paint` |
| `bedroom` | A bed for one or two, a wardrobe, and what else there is room for | `beds`, `corner`, `full`, `tidy`, `colors`, `paint` |
| `dining` | A table with chairs around it, and a dresser | `seats`, `shape`, `corner`, `full`, `tidy`, `colors`, `paint` |
| `study` | A desk with light from a window, shelves, and a chair to read in, but no bed | `desks`, `middle`, `full`, `tidy`, `colors`, `paint` |
| `children` | Beds along the walls, a low shelf for toys, a desk, and a rug to play on | `bunk`, `children`, `desk`, `full`, `tidy`, `colors`, `paint` |
| `kitchen` | Units with a sink, a stove and a fridge along a wall, and a table where there is room for one | `fitted`, `seats`, `fronts`, `full`, `tidy`, `colors`, `wood`, `paint` |
| `bath` | A tub or a shower, a basin with a mirror, a toilet, and a washing machine where there is room for it | `wash`, `washer`, `full`, `colors`, `wood`, `paint` |
| `cafe` | Window tables, a coffee bar and, in a hall, a lounge, wall benches and larger tables | `softSeat`, `rows`, `full` |
| `tavern` | Shared tables, smaller tables along the walls, a bar, casks and fireside benches | `lit`, `rows`, `full` |
| `shop` | A window display, till and fittings for the trade | `goods` (bread, books, flowers, groceries, records, hardware or lamps), `full` |
| `barber` | Hydraulic chairs facing washstands and mirrors, with a bench in the window | `arch`, `waiting`, `full` |
| `laundry` | Banks of coin washers, dryers, benches and tables to fold linen | `stacked`, `folding`, `full` |
| `pharmacy` | A long dispensing counter with scales and walls of labelled drawers | `bottles`, `waiting`, `full` |
| `tailor` | Cutting table and sewing machine, rolls of cloth, dress form and a curtained fitting booth | `fitting`, `open`, `full` |
| `closet` | The small rooms of a home, from a pantry with shelves to a toilet for guests | `serves` (boxes, food, laundry, clothes or toilet), `full` |
| `backroom` | A store, bakery kitchen or restaurant kitchen, with a trolley near a door | `serves` (stock, bakehouse or galley), `cart`, `full` |
| `workshop` | Tools above the bench, work in progress and room to assemble it | `trade` (wood, smith, potter or bicycle), `full` |
| `classroom` | A whiteboard, teaching desk and pupil desks in rows, facing pairs or a horseshoe | `age` (primary or secondary), `seating` (auto, rows, groups or horseshoe), `full` |
| `office` | Workstations with task chairs, low shelves between teams and a meeting table | `meeting`, `plants`, `full` |
| `hotelroom` | A bed with lamps, luggage, a wardrobe and a seat by the window. Above 48 m² it defaults to a dormitory | `beds` (auto, single, double or dormitory), `desk`, `full` |
| `gym` | Treadmills in rows, free weights and stretching mats | `mats` (share of the floor), `mirror`, `full` |
| `gallery` | Framed prints, sculpture on plinths, benches and freestanding walls | `museum` (glass cases), `partitions`, `full` |
| `library` | Bookcases, a ladder, reading tables with lamps and, in a large room, rows of open shelves | `ladder`, `full` |

- `full` is how much else there is, `tidy` how straight it stands (not in a bath), `colors` one of `any`, `earth`, `sea`, `berry`, `forest`, `plain`, and `paint` the color of the
  walls (`none`: as they are).
- With `fitted: true` a kitchen first tries a [fitted run](props.md#fitted-furniture) on a clear wall of at least 2.2 m.
  With `bunk: true` a children’s room at least 2.3 m high gets a loft bed for one, a bunk for two and a separate bed for a third child.
- From 50 m², cafés and taverns use `roomAreas` for service, seating by the walls and shared tables in the middle. Choose `east-west` or `north-south` for `rows` to set the direction of the middle tables. In an office the desks favour side light from the walls with most windows.
- A shop sells groceries by default. A baker keeps racks behind the counter and cakes under glass. A florist sets buckets on steps. A bookshop has a reading corner and a record shop a listening station. Hardware goes with tool boards and lamps hang over tables of smaller lights.
- Behind the shop, give a separate room `"from": "backroom"`. It holds stock by default. Use `"options": { "serves": "bakehouse" }` behind a bakery, or `"options": { "serves": "galley" }` behind a café. Put the shop door first and the yard door second for the pass and the delivery trolley. See [measured sizes](levels.md#how-much-room-a-use-needs).
- The workshop starts as a wood shop. For example, `"from": "workshop", "options": { "trade": "smith" }` gives it
  an anvil and a horseshoe on the bench, with a fire where there is room. Small rooms give up extras first, such as a second table or the ladder.
- They only name [standard pieces](props.md#standard-pieces) as kinds. So a look furnishes them in its own way: with [examples/gnome](../examples/gnome) each becomes one
  for gnomes, with [examples/midcentury](../examples/midcentury) one of the fifties. In the [bath and kitchen](props.md#bath-and-kitchen)
  a look can replace `bathtub`, `shower`, `basin`, `toilet`, `washer`, `sinkunit`, `stove` and `fridge`. The usual sink unit and a fitted run
  both have the id `units`.
- [`roomFrom`](weights.md#a-home-and-a-room) chooses one and sets its options from a sentence, with a decision model.
- Each says [what it can be used as](programs.md#what-a-file-says-about-itself), for `findInStock`.
- `STANDARD_ROOMS`, `standardRooms()` and `standardRoom('living')` list them as the pieces are, with options and text. To make one's own, copy the text from [rooms/](../rooms).

## Limits

- There are no curtains or lamps at the ceiling, and no room for a hall.
- In a scenery rooms are only furnished in the houses one goes into: [`growInsides`](scenery.md#inside-the-houses).
- A room with slanting walls is furnished along those that aren't: a round one needs a straight side of 3 m or so for a double bed.
- Rooms don't know of each other: each rolls its own colors, unless the house has a look.
