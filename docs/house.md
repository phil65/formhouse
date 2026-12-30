# A house from a few lines

A [style](scenery.md#a-style-as-a-program) makes the houses of a village. It makes a single one as well: a house file may name a style instead of
floors, walls and all the rest.

```json
{ "from": "timber", "seed": 7, "wishes": { "bedrooms": 4, "baths": 2, "kitchen": "back" }, "changes": { "living.sofa": "none" } }
```

```ts
const { house, problems, plain } = await growHouse(file, { styleOf: (name) => textOf(name), read })
```

`growHouse` (`formhouse/scenery`) gives a whole `House` with rooms, stairs, doors and furniture, as plain data: it is drawn, checked and measured as any other. The
same lines give the same house, within one release. So one looks at a few seeds, takes one, sets options, and changes by hand what is left to change.

| Field | What it says | Without it |
| --- | --- | --- |
| `from` | the style: one of `STYLES`, or a `.style.ts` by the name its host knows it by | needed |
| `seed` | a whole number; another one is another house | 1 |
| `options` | what [the style has to set](scenery.md#options-of-a-style) | its defaults |
| `look` | what the style and all things in the house hear, or the name of a JSON file with it: [looks](programs.md#looks) | none |
| `use` | a shop or a café at the street, `cafe`, or a list for a row of houses: [which there are](scenery.md#shops-and-cafes) | homes |
| `wishes` | what the rooms are to be: [below](#wishes-for-the-rooms) | what suits the house |
| `changes` | by the id of a thing what is different there, or `none`: [below](#changes-and-freezing) | none |
| `name` | what the house is called | what the style calls it |
| `plot` | `wide`, 6 to 24 m, and `deep`, 6 to 30 m: the room for house and garden | the largest its style asks for |
| `inside` | `false`: only what one sees from outside, which takes a fraction of the time | with its inside |
| `version` | 1, as in any house | 1 |

- Who wins is as everywhere, weakest first: the default in the file of the style, the look, `options`, changes by hand.
- **The style hears** a plot by a street with nothing else near: `at` is `way`, `number` 1, the other sides `open`, the land level.
- **A file is one or the other.** With `from` and `floors` (or `roofs`, `objects`, `scene` …) it is an error. `isStyledHouse(file)` tells which it is, `checkHouse` says of
  one with `from` that `growHouse` makes the house.
- **`problems`** has everything with its place in these lines, as `checkHouse` has it. `checkStyledHouse(file, { styles })` says at once what can be said without growing
  anything. What is wrong with a field or an option is an error, and there is no house. A change that can't be done, a file that is missing and a wish without a place are
  warnings: the house is there without them. When a style fails, a plain house stands in for its own (`plain`), with an error at `from` that has the line.
  `style` has the same as `growScenery` tells it, for whoever works on the style.
- `STYLED_HOUSE_SCHEMA` is the JSON Schema, `styleOptions` has that of the options.
- For an editor: `growHouse` takes a `memory` and a `signal` as `growScenery` does.
- **To choose a style** a host can show one house of it first, with a die (another `seed`), its options (`styleOptions`) and its floors (`planSheet` for each): that says more than a village seen from afar.

## A home to begin with

**`suburb` plans an ordinary home from what one asks for**, as a first version to go on with by hand:

```json
{ "from": "suburb", "options": { "kind": "semi", "area": 130, "garage": "carport" }, "wishes": { "bedrooms": 3, "rooms": ["study"], "kitchen": "front" } }
```

- **`kind`**: `detached`, `semi`, `terraced` or `bungalow`; `mixed` is a detached house here, and some of each in a village.
- **The rooms are `wishes`**, and nothing else says them. `area` is square metres to live on, of all storeys, hall included, garage not; the house has it within some 15 %. Without `area` it is as large as its rooms need;
  with it and without `bedrooms` there are as many as people have in that size. What is left over becomes a dining room, a study, a second bath.
- **The plan** is one people know: front door and stairs in the hall, the living room to the garden, the kitchen beside the table, a toilet for guests at the door, bedrooms and bath upstairs or on the quiet side of a
  bungalow. Every room to live in has a window. It is searched for among some hundred ways to spread the rooms; another `seed` is another one that is about as good.
- **Without `rooms` in the wishes each seed is another household**: it eats in a dining room, in a large kitchen or beside the sofa, and may have a study, a utility room, a guest room downstairs or a second bath, as far as the plot has room for that.
- **What doesn't go together is an error at its field**, and there is no house:

  ```
  options: a bungalow has one storey: leave out storeys, or set kind: detached
  options: 5 bedrooms on 2 storeys need some 125 m2, area is 90: leave out area, or wish for fewer rooms
  plot: a bungalow of 160 m2 and a garage needs a plot some 26 m wide, this one has 20: a wider one, or garage: none
  ```

- **`semi` and `terraced` are one's own part**: the wall to the neighbours stands at the edge of the plot (`scene.plot`), and no window is in it. The neighbours aren't drawn. In a village a style never hears of another house, so there a plot has
  both halves, or a row of two or three, as one body with walls between the homes; each has its own door, stairs and rooms (`left-living`, `right-living`), and `wishes` are for each of them.
- With a [shop](scenery.md#shops-and-cafes) the usual inside planner takes over. A single shop has a flat above where it fits, unless you ask for a bungalow or one storey. In a row, put `home` where the stairs should go. The flat takes `wishes` as space allows. `area` and `garage` are for homes without a shop.
- Rooms under a slanting roof, cellars, balconies and dormers it doesn't have.

`inGerman(house)` from `formhouse/de` gives its storeys, rooms and things German names.

## Wishes for the rooms

```json
"wishes": { "bedrooms": 4, "baths": 2, "rooms": ["study", "dining"], "kitchen": "back" }
```

| | |
| --- | --- |
| `bedrooms` | how many rooms to sleep in, 0 to 12: those for children and guests are among them |
| `baths` | how many bathrooms, 0 to 6. Without it a house with four rooms or more has at least one |
| `rooms` | others there must be: `living`, `kitchen`, `dining`, `study`, `sitting`, `children`, `guestroom`, `storeroom` |
| `kitchen` | where it lies, seen from the street: `front`, `back`, `left`, `right`. It has a wall to that side and lies in that half |

They are for [the step that makes the insides](scenery.md#inside-the-houses), or for a style that [hears them itself](scenery.md#styles-that-hear-the-wishes), such as `suburb`. So every style knows them, and a plot of a village takes them as well:
`changes: { square-3: { wishes: { baths: 2 } } }`.

- The house is planned for what is wished, and what else it has comes after that. One always lives and cooks somewhere. Without wishes it is [up to the seed](scenery.md#what-a-home-has) what a home has.
- **The outside follows no wish**, except in a style that hears them. The others have made the house before anybody asks for rooms, so a cottage has no five bedrooms. What has no place is told and
  is no error: `wishes: 4 bedrooms wished, but the house has 2: it has room for 5 rooms on 1 storey: …`. More storeys (an option of most
  styles), a larger plot or another seed help. A style that hears wishes [refuses](scenery.md#styles-that-hear-the-wishes) what can't be.
- A house with an inside of its own keeps that, whatever is wished: those of `toadstool` have one round room a storey, a living room and a bedroom.

## A floor plan from wishes

When the rooms decide the shape of the house, start with `growPlan` from `formhouse` or `formhouse/scenery`.
It takes the [wishes above](#wishes-for-the-rooms) and the fields below, all optional, together in one object.

```ts
import { growPlan, fillProps } from 'formhouse'

const { house, problems } = growPlan({
  people: 4, area: 130, storeys: 2, street: 'north', garden: 'south',
  kitchen: 'back', rooms: ['study'], seed: 7,
})
if (house) {
  const { house: furnished } = await fillProps(house, {})
  // Show furnished and keep house for editing and saving.
}
```

| Field | What it decides |
| --- | --- |
| `area` | Target in m² between the walls, all storeys together, up to 600. Includes hall and landings. Without it the rooms decide how big the house is. |
| `size` | Instead of `area`, give `[width along the street, depth]` between wall centres in metres, 3.5 to 32 each. A wing or court leaves part of this rectangle open. |
| `people` | 1 to 13. Allows one shared bedroom for the first two people and one each after that. An explicit `bedrooms` wins. Otherwise the space suggests how many. |
| `storeys` | 1 to 3, usually 1. By default at least one bath per storey and one per three bedrooms, rounded up. |
| `shape` | `compact`, `long` (deep from the street), `L` or `courtyard`. Usually compact. |
| `type` | `hall` around the entrance and stairs, `corridor` between two rows, `open` with wide passages through living spaces. On one storey also `shotgun` with rooms in a line, or `flat` off a shared stairwell, which is outside the area. |
| `street`, `garden`, `sun` | Each of `north`, `east`, `south`, `west`. Street and sun default to south, garden to the back. Living and dining prefer the garden and sun. For a garden kitchen opposite the street use `kitchen: 'back'`. |
| `sizes` | By room id in m², e.g. `{ study: 12, living: [20, 26] }`. One number allows 10% either way. Include the room in the wishes. |
| `near`, `away` | Up to 32 pairs of room ids each, e.g. `near: [['kitchen', 'dining']]`. Near wants a shared wall long enough for a door, so both rooms go to one storey where there is space. Living room, kitchen and dining room stay downstairs. Away wants no shared wall. |
| `seed` | Whole number from 0, default 1. Another seed tries other divisions. |

Living room and kitchen are always there. Extra space can become a dining room, study, sitting room or storeroom.
The ids follow the wishes, e.g. `living`, `study`, `bedroom`, `children`, `children-2`, `bath`, `bath-2`.
Read `problems` even with a house. Warnings name missed wishes, an area off by more than 5%, or circulation taking
12% or more. An error leaves no house. Furnishing has its own problems, reported by `fillProps`.

The same call in an agent program **replaces the whole house and plot**, keeps the name and returns the room ids.
The `rooms` guide shows how to edit it afterwards.

**To try variants by a rule of one's own**, a program uses `mark()` and `back(mark)` around `growPlan(wishes)` (or any other edits). Each room in `house.rooms` has `area`, `size`, `windows` (the compass sides it has exterior windows or glass doors to) and `through` (the rooms one has to walk through from the hall or landing), and `problems()` has the plan's warnings. When the host hands in `props`, `furnish(ids?)` furnishes rooms inside the try so `freeFloor(room)`, `emptySpot(room)`, `house.text(room)` and `problems(room)` read them too. For what no number says, a host brings a [decision model](weights.md#asked-by-a-host) along itself.

[`homeFrom`](weights.md#a-home-and-a-room) makes these wishes and a look from a sentence, with a decision model.

### The steps by themselves

`growPlan` runs all of its steps at once and picks by our taste. Five functions in `formhouse/scenery` (and in agent
programs and `*.house.ts`, with types in `formhouse/home`) expose the steps as plain data so a caller can substitute its
own rule, edit walls, or choose its own inner doors in between:

- **`planRooms(wishes)`** returns the list of rooms the wishes come to (`PlanRoom[]`): `id`, `kind`, `floor`, `usual`,
  `least`, `most` (in m²), `wide` (shortest side in m), and flags `day`, `sleeps`, `wet`, `light`.
- **`planLayout(wishes)`** returns one empty layout (`PlanLayout`) for that seed without scoring or choosing: `outline`,
  `size`, optional `cut` (L-wing or courtyard), `type`, compass sides `street`, `garden`, `sun`, `entry` (front-door
  midpoint), optional `stairs`, `seed`, and `floors` with `hall` rectangles and `spaces` (`id`, `rect` as
  `[west, south, east, north]`, net `area`, clear `size`, compass `sides` with room for a window, `hall` touch with room
  for a door, and `doors` to neighbouring spaces).
- **`checkLayout(layout)`** validates an edited layout (moved walls, split or merged spaces, adjusted hall) and returns a
  fresh `PlanLayout` with recomputed `outline`, `area`, `size`, `sides`, `hall` and `doors` before rooms are assigned.
- **`scorePlan(layout, rooms, options?)`** evaluates an assignment (`Record<string, string>`, mapping each space id to a
  room id such as `{ 'g-1': 'living', 'g-2': 'kitchen' }`) with our taste as named numbers (`PlanScore`): `sizes`,
  `shape`, `light`, `ways`, `neighbours`, `stack`, `hallShare`, the resolved `doors` pairs, plus `unreachable`, `dark`
  and `narrow` room-id lists. `options` accepts any `PlanWishes` plus optional explicit `doors` (pairs of room ids, using
  `"hall"` or `"landing"` for the floor hall, such as `[['hall', 'bedroom'], ['bedroom', 'bath']]`).
- **`drawPlan(layout, rooms, options?)`** builds the house from a layout, room assignment, and optional wishes / explicit
  `doors`. In `formhouse/scenery` it returns `PlanGrowth` (`{ house?, problems }`); in agent programs and `*.house.ts` it
  replaces the house (keeping its name) and returns `{ rooms, problems }`. Unreachable rooms, missing windows, tight
  sizes or missed wishes are returned as warnings in `problems`; only broken geometry or invalid ids are errors.

### Rooms in a house that is there

`growPlan` draws a house around the wishes. When there is a house already, with outer walls and nothing in it, `growRooms` divides that one, in the
programs of an agent and in [those of a house](#a-program):

```ts
shell({ size: [10, 8] })
for (const wall of ['g-south', 'g-east', 'g-north', 'g-west']) for (const at of [2, 6.5]) add('window', { at }, wall)
addStorey()
growRooms({ bedrooms: 3, seed: 2 }) // ['hall', 'living', …]
```

- It takes the [wishes above](#wishes-for-the-rooms) and a `seed`, all optional. It is the planner that makes the [insides of a scenery](scenery.md#inside-the-houses): it goes by the size of the
  house, its windows and its front door. The rooms furnish themselves afterwards, as those of `growPlan` do.
- **Empty** is a house with a front door and one room on each storey that nothing furnishes. Anything else is refused with what to do instead, and nothing changes. It also refuses walls that
  don't meet at right angles, stairs that come up from a cellar, and a flat with its stairwell.
- Outer walls, windows, roof, garden, things, colors and floors stay (when furnished, a room program such as `bath` can still supply its own floor or wall finish). What stands where a wall or a door is now is told. Stairs between the storeys are its own, in the place of those that were there.
- **Another division**: use `mark()` and `back(mark)` in a program, or undo and give another seed. It remembers no empty house. Small houses have few distinct divisions, so different seeds can produce the same layout.

### How the plan is chosen

The hall comes first. In a trial with twelve seeds, cutting a 10 m square freely into eight rooms and taking the smallest
street room as the hall gave 27 shared stretches long enough for a door (1.2 m). Reserving the hall before cutting gave
53. That leaves more bedrooms with their own way in and a place for the stairs on every storey.

The planner assigns rooms to storeys, tries 160 divisions and uses shared walls to find possible doors.
Only day rooms may be on the way to another room. Two passes try swapping each pair of rooms on a storey.
For the best twelve plans it tries sliding a partition 48 times each. Short walks, daylight, sizes and proportions,
neighbours, walls over walls and wet rooms over wet rooms all count. The search can miss a fit.
It draws the best candidates in order and keeps the first that passes `checkHouse`, has windows for the occupied rooms
and lets one reach every room from the front door.

## A large building from wishes

A school is no home made larger. `growCorridors` plans one as a town is planned: the corridors first, as streets,
then the rooms in rows beside them, as houses on plots ([where that comes from](reading.md#large-buildings-from-real-ones)).

**It is a trial**: one storey of a school, and only `formhouse/scenery` has it. The wishes will change when a second storey and a
second kind of building come, so don't build on their shape yet.

```ts
import { fillProps } from 'formhouse'
import { growCorridors } from 'formhouse/scenery'

const { house, problems } = growCorridors({ kind: 'school', rooms: { classroom: 12, gym: 1 }, seed: 3 })
if (house) {
  const { house: furnished } = await fillProps(house, {})
}
```

| Field | What it decides |
| --- | --- |
| `kind` | `school`, the only kind so far and what it is without the field. |
| `rooms` | How many of which, by their names in the table of the kind, 0 to 60 each: `classroom`, `library`, `gym`, `office`, `staff`, `toilets`, `store`. What isn't named is there as often as usual: twelve classrooms, a library, a gym, an office, a staff room, and two toilets at every place where corridors meet. |
| `shape` | The corridors: `bar` is one, `L` has a wing at one end, `T` a wing in between, `U` two wings and `comb` three. Without it an `L` or a `T` by the seed, a `bar` for few rooms or a narrow `size`. |
| `size` | The room there is, `[along the street, back from it]` in metres, 10 to 500 each. The building is as large as its rooms need and no larger than this. With or without it no side is longer than 200 m: a wall is no longer than that. |
| `street` | `north`, `east`, `south` or `west`, usually south: the front door is on that side and the wings go back from it. |
| `seed` | Whole number from 0, default 1. Another seed puts the wing, the gym and the library elsewhere. |

- **It is an ordinary house**: one storey of walls, rooms, doors and windows with ids (`classroom-7`, `classroom-7-door`, `gym`, `corridor-2`, `front-door`, `exit`), so everything is changed one by one afterwards, as in a home.
  Rooms name their program (`from: 'classroom'`), and a host that fills the house furnishes them. The gym, the toilets and the entrance hall have none and stay empty:
  a hall for sports has no program yet, and `gym` would put running machines there.
- **Where rooms lie** is in the table of the kind: classrooms and the library in the rows on both sides of a corridor, the gym across the end of one, as wide as the building is there, office and staff room beside the entrance hall,
  toilets where corridors meet, on both sides of every wing. Who counts them gets so many, in turns around the wings. Each has one door onto its corridor, and rooms people stay in have windows. Corridors end in a door to the outside where no hall stands.
- **Rows are whole bays**, the width of a classroom. What a row has left is filled with storerooms. Where a wing leaves the bar, the rows have no windows: one storeroom beside the toilets on each side of the wing is usual there.
  From two storerooms more than those on, a warning says so: in a row with windows, or in the dark where somebody asked for fewer toilets. Storerooms somebody asks for lie where corridors meet as well, unless a larger room would have no place then.
- **The smallest building that takes the rooms** is built. Where it doesn't fit `size`, one with more bays is tried, with longer wings and a shorter bar, as long as it isn't mostly storerooms.
- **What can't be is an error at its field**, and there is no house. A shape it names is one that is built for the same wishes:

  ```
  size: these rooms need 70 by 34.2 m as a T, and size is 80 by 20: choose shape: "bar", give more room, or ask for fewer rooms
  rooms: 3 halls each need the end of a corridor, and an L has 2: ask for 2 at most, or choose shape: "T"
  shape: too few rooms for a comb, most of its rows would be storerooms: ask for more rooms, or leave out shape
  rooms: too many rooms for a bar, it would be 260 m long and no side may be longer than 200 m: choose shape: "L", or ask for fewer
  ```

- **The table of a kind** is in `src/scenery/corridors/kinds.ts`: for each kind of room the metres of corridor it takes, where it lies and how many are usual. Neither it nor the shapes
  are exported while this is a trial. `bun scripts/corridors.ts --draw out/school.svg` puts ten seeds on a sheet; `--walks` goes from the front door into every room.
- **It takes** 10 to 25 ms for a school of twelve classrooms and 30 to 70 ms for one of thirty, most of it for `checkHouse`. Whether doors lead into every room from the front door it asks
  the doors, not a walk through the house. A refusal takes 20 to 150 ms where it looks for a shape to advise, for it plans that one, too. Hundreds of rooms take seconds.
- Stairs and more storeys, other kinds of buildings, a program for a sports hall and for toilets, and a place for one in a scenery it doesn't have yet.

## A program

One particular house whose sizes one can set, such as a shed of any width or a home with one to four bedrooms, is a program:
`tiny-home.house.ts`. A style makes many houses, one for each plot of a place; this makes one, with the functions an agent has.

```ts
import type { Dice, OptionsOf } from 'formhouse/home'

export const options = {
  width: { type: 'number', minimum: 2, maximum: 8, multipleOf: 0.25, default: 4 },
  windows: { type: 'integer', minimum: 0, maximum: 3, default: 1 },
} as const

export default function shed({ width, windows }: OptionsOf<typeof options>, dice: Dice) {
  const room = shell({ size: [width, 3], roof: 'shed' })
  for (let i = 0; i < windows; i++) add('window', { at: ((i + 1) * width) / (windows + 1), width: 0.8, height: 0.8 }, 'g-north')
  add('custom', { from: 'workbench', place: { room, against: 'north' } })
}
```

```json
{ "from": "shed.house.ts", "seed": 2, "options": { "width": 5.5 }, "changes": { "window": "none" } }
```

- **What is there**: `house` to read, `shell`, `growPlan`, `planRooms`, `planLayout`, `checkLayout`, `scorePlan`, `drawPlan`, `growRooms`, `mark`, `back`, `freeFloor`, `emptySpot`, `addRoom`, `split`, `join`, `addStorey`, `moveWall`, `add`, `set`, `remove`, `edit`,
  `check`, `problems`, `pattern`, `prop`, `power`, `quantities`, `arc`, as in the [guide for programs](../src/agent/run-guide.ts). It begins with a small empty house:
  `shell` or `growPlan` put another in its place. What `import type` brings also tells an editor what these are.
- **`options`** are those of a [piece](props.md): numbers with a range, words to choose from, colors, switches. The function gets them first,
  `dice` second: the same options and seed are the same house, so there is no `Math.random`.
- **What can't be done throws**, and the message says what would go. Several places are tried with `try`, or with `check` before it.
- **[`quantities()`](quantities.md)** says how much floor, wall and window it has so far. Its `pieces` are only those the program has put there itself.
- **Rooms are empty while it runs.** `from: 'bedroom'` furnishes them afterwards, around what the program has put there; `set(room, { changes: … })`
  says what is to differ. So it takes tenths of a second, the furniture one to three.
- **From outside** it is like a style: `growHouse(lines, { styleOf })` gets its text by the name in `from`, which ends in `.house.ts`. `seed`, `options`,
  `look` and `changes` are heard; `wishes`, `plot` and `use` are not, that is what options are for. `inside: false` leaves the rooms
  empty, for a control that is being moved. `houseProgramOptions(text)` gives what it has to set. An error has the line of the program, and there is no house then.
- [examples/programs](../examples/programs) has a shed and a home.

## Changes and freezing

`changes` reach everything in the house by its id, outside and inside, with the rules of [all changes](programs.md#changes-by-hand): `living.sofa`,
`kitchen-door`, `stairs`, `living` for the room itself (`{ "from": "study" }`). Outside each style has ids of its own, `front-door` or
`door-s`: they are in the `House` that was made. Changes stay when the look, an option or a wish changes, as long as there is a thing of that id.

**To freeze it, write `house` in the place of the lines.** It is plain data without a file, a seed or a style, so it is the same house from then on, whatever becomes of the style. Not when
`plain` is there: that is none to keep. From then on it is changed as any house is, things are added to it, and wishes and seeds are over. Its pieces have no sliders any more, as in a
frozen scenery. It has 60 to 350 kB.

## Later

- Things of one's own beside those of the style (`objects`), and the season and the hour (`scene`), without freezing it.
- Edits by hand that go into `changes` by themselves, as they do for rooms and pieces.
- A room on a particular storey, such as a bedroom on the ground floor.
