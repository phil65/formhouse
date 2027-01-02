# One contract for all programs: piece, room, house, scenery

The way of working this is for: somebody has several first versions made from a few lines, picks one from a sheet of pictures, and then only
polishes. So a file on every level is the same thing: **options and one function**.

```ts
export const options = { width: { type: 'number', minimum: 0.65, maximum: 1.1, default: 0.8 } } as const

export default function armchair(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  return { name: 'Armchair', parts: [part('seat', { … }), set.pillow && part('pillow', { … })] }
}
```

`where` is what it may know of its surroundings, `dice` chance by name, `set` all options. It gives plain data.

| Level | File | Hears | Gives | State |
| --- | --- | --- | --- | --- |
| Pattern | `*.pattern.ts` | nothing | an SVG, its size and optional roughness and relief | **built**, [patterns](#patterns) |
| Piece | `*.prop.ts` | how high the room is | parts, small things on it | **built**, [props](props.md) |
| Suite | `*.suite.ts` | a rectangle/box, its walls and corners, caller `place` | things, `minSize`, `idealSize`, `drop` order | **built**, [rooms](rooms.md#furniture-suites) |
| Room | `*.room.ts` | walls with their free stretch, doors, windows, what is there | things and suites with a `place`, colors | **built**, [rooms](rooms.md) |
| Several things | `*.build.ts`, in the house itself | nothing | things in a frame of its own | **built**, [builds](builds.md) |
| House | `*.style.ts` | the plot: size, slope, neighbours' sides | a `House` | **built**, [by itself](house.md) and in [sceneries](scenery.md) |
| Scenery | a data file | nothing | plots that name a style | **built** |

## Rules

Built, for pieces and rooms, and as far as they apply for styles:

1. **Helpers check at once** and give back what they made: a mistake has its line. What is made and not given back is a warning.
2. **One way to name a file of the next level**: `from`, `options`, `seed`.
3. **What fails is replaced by something plain or left out**, the rest is there, and the reason names file and line. Wrong options are the
   fault of the file that asked.
4. **What is filled in never gets into the written file.**
5. **Without a seed it is the id**, or for what a program puts somewhere, the seed of that and the id there. So things differ, and stay as they are.
6. All files run through `generatorOf` from [madmanscript](https://github.com/phil65/madmanscript). Options can be read
   without making anything. Formhouse adds the `axis` and `means` checks in `src/sandbox/options.ts`.

## What a file says about itself

Every file may say what it is, in the same three fields on every level. A piece, a room and a style export them, a look has them as `"meta"`:

```ts
export const meta = {
  about: 'A chair from one bent sheet of wood, on four slanting legs',
  roles: ['chair'],
  tags: ['midcentury', 'wood'],
} as const
```

- **`about`**: one line of up to 140 letters.
- **`roles`**: what it can be used as, one or more words of `ROLES[level]`. Some are wider than others: a `chair` is a `seat`, a `townhouse` a `home`; the file only
  says the narrow one. Another word is a warning with the closest one, for only who looks for that very word finds it.
- **`tags`**: where it fits. Any words in small letters with hyphens; `TAGS` has those to agree on: era, culture, setting, material, mood. A tag is a hint and refuses nothing.
- **`product`**, of a piece only: [which product of a shop](quantities.md#products) it is.
- **`mass`**, of a piece only: what it weighs in kilograms, where its parts [can't tell](quantities.md#what-things-weigh): a machine, a car.
- Sizes, colors and what can be set aren't there: they are in the options, or in what is made.

`STOCK` (`formhouse/scenery`) lists the pieces, rooms, styles and layouts that come along, `stockItem(name, text)` reads the same from a file of one's own, and `findInStock` sorts them by a wish:

```ts
import { stockItem } from 'formhouse'
import { findInStock, STOCK } from 'formhouse/scenery'

const { item, problems } = await stockItem('shell.prop.ts', text)
const stock = item ? [item, ...STOCK] : STOCK
findInStock(stock, { level: 'piece', role: 'seat', tags: ['midcentury'] }) // the best first
findInStock(stock, { level: 'style', role: 'home', tags: ['coast', 'brick'] })
```

`level` and `role` decide what is in the answer, `tags` and `text` only the order.

**Files are chosen when a house or a place is written, never when it is drawn.** What is written then names them. So a file more in the stock changes nothing that is there,
and nothing in formhouse asks for a role or a tag while it makes something.

`propOptions`, `roomOptions` and `styleOptions` give `meta` beside the options, and `checkProp` and `checkRoom` tell what is wrong with it. All of that are warnings: a file without it works as well.

## Patterns

Give a material a name and use it as a surface, for example `"surface": "drive"`.

```json
{
  "materials": {
    "drive": { "from": "gravel", "options": { "color": "#b9b2a4" }, "seed": 3 },
    "doors": { "from": "wood", "options": { "kind": "oak", "knots": 0.3 } },
    "lining": { "from": "dots.pattern.ts" }
  }
}
```

`filesOf` reports these names with kind `pattern`. Give the files to `fillProps`. Where the host supplies no file,
`wood`, `gravel`, `tiles` and `wallpaper` use the [standard drawings](../patterns). The material name supplies the
seed when it is left out. Save the original house and draw the filled one. The existing `{ image, size }` form still works.

Use `"surface": "doors"` on a door and `"look": { "values": { "wood": "doors" } }` on the house to give
its furniture the same oak. Any [piece color](props.md#one-material-for-many-pieces) in a look or in `options`
can name a house material. Wood also takes a kind such as `walnut`, drawn once for the house unless it already has
a material of that name. A pattern can return `grain: true` to run its drawing along the long edge of each face.

A file such as `dots.pattern.ts` can be this small.

```ts
import type { Dice, OptionsOf } from 'formhouse/program'

export const meta = { about: 'Printed dots', roles: ['wallpaper'], tags: ['paper'] } as const
export const options = { ink: { type: 'string', format: 'color', default: '#355952' } } as const

export default function dots(_where: unknown, dice: Dice, set: OptionsOf<typeof options>) {
  const radius = dice.whole('radius', 3, 6)
  const svg = `<svg viewBox="0 0 20 20"><rect width="20" height="20" fill="#efe9d8"/>
    <circle cx="10" cy="10" r="${radius}" fill="${set.ink}"/></svg>`
  return { svg, size: [0.06, 0.06], roughness: 0.9 }
}
```

`size` gives the width and height of a repeat in metres. `roughness` runs from 0 to 1.
For relief, return `relief: { svg, depth }` alongside the color drawing. Give both drawings the same
coordinates. Black is low and white is high, with `depth` metres between them, greater than zero and at most one.
Both drawings pass the same checks as inline SVG. The renderer takes slopes across the edges of the repeat.

`freezeHouse` puts the finished drawings in the place of the names, as `{ image, size, roughness, relief }`, so the house
can be packed into a parcel.

`patternOptions(text)` reads the options and metadata. `checkPattern(text, { options, seed })` gives the
material and any problems. `standardPattern('wood')` gives its source and options.
`findInStock(STOCK, { level: 'pattern' })` lists the patterns.

## Looks

A **look** is plain data that every level hears, written in place or as the name of a JSON file (`"look": "rustic.look.json"`):

```json
{ "values": { "era": "rustic", "wood": "#8a5f38", "accent": ["#c9402f", "#e0a030"] },
  "kinds": { "armchair": "toadstool.prop.ts", "chair": ["spindle.prop.ts", "chair"], "bench": "sofa" } }
```

- **`values`**: each program takes those it has an option for, if the value fits; the others are not for it, and nobody hears of them.
  An option of another name says which one it takes: `beams: { …, look: 'wood' }`. A value for `beams` itself is stronger.
- **A list means one of these**, or with [weights](weights.md) how often each, `"era": { "rustic": 8, "classic": 2 }`, in `values` and in `kinds`, up to 24, rolled once per house: all its things have the same one. In a scenery it goes
  by the seed and the plot, for what is outside by the seed. A house by itself has no seed, so there a list always gives the same one.
  For a piece option marked `means: 'piece'`, a list or weights in `values` is not rolled once per house but handed on as it is so `put()` rolls each spot separately.
- **`kinds`**: what stands for a kind of thing, a `from` without an ending (`"from": "armchair"`). Without one it is what the host
  has under that very name, else the [standard piece](props.md#standard-pieces); of a kind that has none the thing is missing, with the line to write. Options the named file doesn't have fall away.
  - It is a **file**, whose name has an ending, or **another piece that comes along**, by its name: `"bench": "sofa"`. For a room it is another room.
    A name that is none of these is wrong in the look, with the closest ones.
  - A name there is what it is without any look: the file the host has under it, else the piece that comes along. What `kinds` says about that name isn't
    looked up again, so there are no chains and no circles: `{ "sofa": "bench", "bench": "sofa" }` swaps the two. And `"chair": "chair"` is the usual chair again, as one of a
    list or against an outer look.
- `look` may stand in a scenery, on a plot (in `changes`), at a house, a room and a thing. An inner one is laid over the outer one, name by name.
  A [room](rooms.md) that furnishes itself rolls colors of its own: they are weaker than any look, the default of the file aside.
- **Who wins**, weakest first: the default in the file, the look from the outside in, what the file above asks for (`options`), what
  somebody changed by hand (`options` in `changes`). A look is always the weaker one, also on one plot: where the scenery sets `walls`, its house
  needs `options: { walls: … }` there.
- What is wrong in a look is left out and the rest counts: a warning with the line in its file. Written in place it is an
  error at that field.
- Names to agree on: `fabric` (seats), `soft` (curtains, rugs), `cloth`, `wood`, `metal`, `accent`, `era`, as in the
  [standard pieces](props.md#one-file-or-two), and `walls`, `roof`. Styles and pieces
  only follow a look in what they have an option for. The [styles that come along](scenery.md#options-of-a-style) take a color for
  `walls`, `roof`, `wood` (all of it) and `accent` (shutters, doors).

## Changes by hand

They survive making it again:

```yaml
changes:
  square-2: none
  mill-lane-l3: { seed: 2, changes: { front-door: { surface: '#b3261e' } } }
```

- An id, and `none` or what is different: `seed`, `options`, `from`, `look`, a plain field, and `changes` for what is in it. `null` takes a field away, and in the `changes` of a thing one that its program made.
- `changes` may stand in a [scenery](scenery.md#changes-by-hand), by plots, ways and blocks, in a [house from a style](house.md#changes-and-freezing), by its things, and at a thing with `from` in a [house](props.md#changes-by-hand), by
  parts, and at a [room](rooms.md#changing-something-by-hand) with `from`, by its things. Inside
  of these it goes on: the things of the house, their parts, the parts of what stands on them, six deep at most.
- Everything is made as if there were no changes, and they are laid over it: without the chair nothing else moves. A change whose thing is gone
  stays, does nothing, and says so. One that would leave something broken is left out, with the reason, and the thing is as it
  was made.
- A name or an id can't be changed, for the change is found by it.
- So a program names things by what they are for (`chair-left`, not `thing-7`), names its dice after them, and makes last what is only there sometimes.

## Freezing

A seed is no promise over releases. For a finished film, or for a file that goes elsewhere, the made data takes the place of what made it:

- `freezeHouse(house, files, { ids })`: pieces, all or some, become parts with a `recipe` that keeps their sliders. Of a room the things are written down first;
  `settleRooms(house, files)` does only that.
- `growHouse(file)` gives the frozen house right away: written in the place of [the lines that name a style](house.md), it stays.
- `freezeScenery(scenery, grown, ids)`: houses, all or some, stand in `changes` of their plots as they are.

Built from it, everything is exactly the same as before. What is frozen no longer follows a look, a seed or its file.

## Kinds of your own

A host that has another kind of thing made by such files (a figure, a tune, a pattern) runs them with what runs pieces, rooms and
styles here. The entry `formhouse/program` knows nothing of houses:

```ts
import { chance, CodeError, generatorOf, optionFaults, optionsIn, valuesOf } from 'formhouse/program'

const program = generatorOf(text, { timeout: 2000, most: 400_000 }) // milliseconds a call, bytes of what it gives back
const { options, wrong } = optionsIn((await program.constants(['options'])).options)
const faults = optionFaults(options, set) // what somebody set that the file has no option for, or that doesn't fit
const data = await program.make(input, (name) => chance(seed, name), { settings: valuesOf(options, set) })
```

- The file is TypeScript or JavaScript in one text: `export const options` (if it has any) and `export default function (input, dice, set)`.
  Types and `import type` lines are left out; nothing is loaded.
- **The same input, settings and rolls give the same data** in every engine: no clock, no `Math.random`, and each call begins anew.
  `dice.between(name, from, to)`, `whole`, `pick` and `chance` ask the host's `roll` for a number from 0 to 1 by name.
- What fails throws a `CodeError` with the `line` of the text as it was written, and `kind`: `read` (it never ran), `run`, or `endless`
  (it didn't stop in its time).
- `schemaOf(options)` is a JSON Schema for a page with sliders. `helpers: ['part']` puts functions of the host into the file, and
  `make` gets `help(helper, name, fields, line)` for each call; `fail(message)` in it is an error at that line.
- Give `generatorOf` a map of `functions` for calls that can also appear in constants. For calls that only make sense during
  one run, give it the names in `during` and pass their `functions` to `make`. Each function receives its arguments separately.
  Give each parameter the type `unknown` and check what the file supplied.
- **What the data are is the host's business**: check them as anything from outside, the file may give back whatever it likes.

## After that

1. Pieces for a kitchen, a bath and a garden, and rooms from them; pictures, curtains, lamps at the ceiling.
2. `scale` beside a scenery, a house or a piece: made and checked at normal size, scaled as a whole at the end.
3. Helpers for styles: `wall(id, …)`, `opening(id, …)`, `object(id, …)`.
4. The workshop edits such a file instead of adding steps, if a comparison shows that pieces get as good that way.
