# Settings: a whole place from a small file

A design; nothing of it is built yet. A **setting** is a village grown from some 15 lines, as a backdrop for films that
an agent writes. Its 40 houses as data are 626 kB of JSON; here it names a style and a seed, sets by hand what matters,
and gets a picture and the names of what is there.

The idea of an ordered list of rewrite rules is from [MarkovJunior](https://github.com/mxgmn/MarkovJunior). This is no
port: our rules match walls, bays and roofs, not colored cells. Most of the saving comes from seeds and from styles
written once. What a later stage brings is marked with its number, as in ③.

## The file

formhouse takes an object, as for a house; the host reads the file, here YAML. Metres and degrees, x east, y north; a
paved square lies around `[0, 0]`, the ways lead out from it.

```yaml
version: 0
seed: 7
style: fachwerk
ground: { hills: 4, river: { along: [[-90, 40], [0, 34], [90, 45]], wide: 7 } }
village: { houses: 40, ways: [Mill Lane, Church Way, Long Street] }
trees: 120
keep:
  - { id: smithy, house: smithy.house.json, plot: mill-lane-l2 }
  - { id: church, house: church.house.json, at: [48, -70], facing: square }
plots:
  mill-lane-l3: { seed: 2 } # another house here, please
  long-street-r1: empty
```

| Field | What it says | Without it |
| --- | --- | --- |
| `version` | how the file is read **and** laid out; 0 is the trial, which promises nothing | needed |
| `seed` | a whole number; another one is another place | 1 |
| `style` | the name of a rule pack | needed |
| `ground.size`, `.hills` | metres a side, 100 to 400; how far the highest point is above the square, 0 to 30 | 260, 0 |
| `ground.river` | one river: `along`, 2 to 12 points of its curve, and `wide`, 2 to 20 | no river |
| `village.houses` | how many to grow, 0 to 100, without those in `keep` | needed |
| `village.ways` | the names of 1 to 5 ways; ids come from them (`mill-lane`) | three: `way-1` … |
| `trees` | how many, 0 to 400 | 60 |
| `keep[]` | a house made by hand: `id`, `house` (a file name), and `plot` (an id) or `at` (a point) | none |
| … `front`, `facing` | the side of the house that is its front; with `at`: degrees, or the way or `square` it looks at | the side with the first outer door; the nearest way |
| `plots` | by id: `{ seed }` for another house, or `empty`: then one more comes at the end | none |

A `keep` house stands with the middle of the rectangle around its outer walls on its point; on a plot its front is where
the grown one would have it. The first way that meets the river crosses it, others end at the bank: there is one
`bridge` at most. `square`, `river` and `bridge` are no ids for anything else.

## From the file to the picture

1. Hills on a grid, flat at the square, with the bed of the river; then the ways, from the square outwards.
2. Slots around the square and on both sides of the ways → places a house may have, each with an id and an order.
3. Rules of the style for each slot → its mass: a `House` with floors, outer walls in bays and a roof.
4. `keep` takes the slots it stands on. Of the others the first `houses` are the plots.
5. The other rules, on every mass → the same `House`, finished from outside. Then trees where nothing else is.

`checkSetting` comes before that, `buildSetting` makes three.js objects of the result, which is plain data:

```ts
interface Grown {
  ground: { size: number; step: number; heights: number[]; water?: { level: number; along: P2[]; wide: number } }
  square: { outline: P2[]; surface: Surface }
  ways: { id: string; name: string; line: P2[]; wide: number; surface: Surface }[]
  bridge?: { from: P2; to: P2; wide: number; height: number }
  houses: { id: string; kept: boolean; at: P2; rotation: number; height: number; order: number; house: House }[]
  free: string[] // ids of slots without a house
  trees: { at: P2; size: number; rotation: number; order: number }[]
}
```

- **A house stays in coordinates of its own.** Roofs are rectangles along the axes, so no house can be turned in its
  data. `at`, `rotation` and `height` put it into the place. Grown ones have their front in the south.
- **A mass is a valid `House`** before the first rule: walls, a room for each floor, a roof, and an attic floor, because
  a window in the gable needs a floor whose wall it is in. If a style fails, a plain house is left, not a hole.
- **Every slot is level**, as high as the way or the square before it, and runs into the slope within 3.5 m; where that
  is more than 1.5 m off the hill there is no slot. So a hand-made house stands as in its own file, with its steps, its
  bench and its base, which reaches only 10 cm into the ground. Used or not, all slots are level, so the ground doesn't
  change with the houses; only a `keep` with `at` levels a spot of its own.

## The rule core

One function: `grow(rules, things, seed)`. A **thing** has an `id`, a kind and facts, new after every change:

| Kind | Facts, besides those of what it belongs to |
| --- | --- |
| `plot` | `at` (`way`, `square`), `number` on its way or around the square |
| `house` | `mass`, `floors`, `below` (the material of the ground floor) |
| `wall` | `side` (`street`, `back`, `left`, `right`), `floor` (`ground`, `upper`, `attic`), `length`, `material`, `framed`, `windows`, `free` (how far to the next slot) |
| `bay` | `place` (`end`, `middle`, `inner`); `beside` and `under`, what is there: `none`, `window`, `door`, `brace`, `rail` |
| `roof` | `pitch` |

A **bay** is a piece of an outer wall, some 1.5 m wide, that holds one thing. A **rule** finds a kind of thing `where`
its facts fit (a value, a list, or `{ min, max }`; `beside` on both sides), perhaps by a `chance`, and does one thing:
`put` something into a bay, `set` a fact from a short list, or `add` a chimney. No code and no expressions.

1. Take the first rule in the list that has a match: a thing that fits and that this rule hasn't had yet.
2. Take one of its matches at random, apply the rule, note that it has had this thing. Failed by `chance` counts, too.
3. Begin at the top again. When no rule has a match, it is done.

- **`put` only matches where the thing fits**: an empty bay, for a window one high enough under the roof; of a wall it
  takes the fitting bay nearest to the middle. So no style can put a window in a door's place.
- **It ends, whatever the rules say.** No rule makes a thing, and each has every thing at most once.
- **Chance is no stream of random numbers**, in which one more rule would shift every number after it. Every number is a
  hash of the seed, the rule and the thing; the match taken "at random" is the one with the smallest hash.
- **A rule for plots sees one plot, never the others.** With "one inn in the village" a new house could take the inn
  away from an old one. So there is no "at most one"; "the first plot at the square" says it by the place.

## A style

```js
export const FACHWERK = {
  slot: { wide: [11, 16], deep: [16, 24], setback: [0.5, 2.5] },
  masses: { // the first one, unless a rule says otherwise; `floors`: how many, with their shares
    house: { wide: [6.5, 9.5], deep: [8.5, 13], floors: { 1: 0.3, 2: 0.7 }, height: 2.5, bay: 1.45, pitch: [48, 56] },
    inn: { wide: [10, 12], deep: [12, 15], floors: { 2: 1 }, height: 2.8, bay: 1.5, pitch: [46, 50] },
  },
  window: { wide: 0.95, high: 1.15, sill: 0.95 },
  colors: { wall: ['plaster:#f1e7d0', 'plaster:#efe0b9'], roof: ['rooftiles', 'rooftiles:#9a4a38'], // one for a house
    beam: ['#4a3324', '#3b2a20', '#5a3d2a'], shutter: ['#4f6b4a', '#7b3a32', '#3f5a70'] },
  rules: [
    { id: 'inn', find: 'plot', where: { at: 'square', number: 1 }, do: { set: { mass: 'inn' } } },
    { id: 'stone-below', find: 'house', where: { floors: 2 }, chance: 0.5, do: { set: { below: 'stone' } } },
    { id: 'framed', find: 'wall', where: { material: 'plaster' }, do: { set: { framed: true } } },
    { id: 'door', find: 'bay', where: { side: 'street', floor: 'ground', place: 'middle' }, do: { put: 'door' } },
    { id: 'in-line', find: 'bay', where: { floor: 'upper', under: ['window', 'door'] }, do: { put: 'window' } },
    { id: 'braces', find: 'bay', where: { framed: true, place: 'end' }, chance: 0.7, do: { put: 'brace' } },
    { id: 'windows', find: 'bay', where: { free: { min: 2.5 }, beside: ['none', 'brace', 'door'] }, chance: 0.75,
      do: { put: 'window' } },
    { id: 'long-wall', find: 'wall', where: { length: { min: 5 }, windows: 0 }, do: { put: 'window' } },
    { id: 'rails', find: 'bay', where: { framed: true }, do: { put: 'rail' } },
    { id: 'chimney', find: 'roof', chance: 0.8, do: { add: 'chimney' } },
  ],
}
```

Tried in a throwaway core with 200 houses, 62 steps each: all have a window beside the door, and `checkHouse` has
nothing against any, once its check of doors looks at the parts of a frame, not at the box around it.

**What the vocabulary covers**: houses of one block with a gable roof, one kind of window, plain or framed walls; a
brick village or white cottages. A town with flat roofs also needs roof types, openings of several sizes, slots without
gaps, then balconies and wings: more in masses and in `put`, not in the core.

## Seeds and what stays

The dice of a house are the hash of the setting's seed and its plot's id, or of its own `seed` in `plots`. Ids say where
a plot is: the way, the side seen from the square, the number of the slot (`mill-lane-l3`), and `square-1` onwards.

- **More houses**: slots, their level and their masses don't depend on the number, so `houses: 41` is the 40 before and
  one more, at the end of the order, which runs from the square outwards.
- **Another `seed` in `plots`** changes that house. No house knows its neighbours: `free` ends at the next slot.
- **A new `keep`** takes the slots it stands on, and as many houses come at the end.
- **A new way** at the end of the list takes the slots it crosses and may change `free` beside it. A renamed one has
  other houses.
- **A plot becomes a house of its own**: `houseOf` gives the grown `House`, and `keep` takes it back when somebody has
  worked on it. It has one room a floor and no stairs yet.

**Same file, same place, also in years** ③, since a film has cameras between these houses. From `version: 1` on it
stands for the format and for steps 1 to 5: a change that would move anything in old files is a new `version`, and the
old code stays. Released styles never change. Tests then hold a hash of a few places in Node and in Bun: `Math.sin`
differs in the last digits between them, so lengths are rounded to 1 mm before anything is decided by them.

## Checks

`checkSetting` finds everything at once, as `Fault`s with the thing and the field. Errors say what to write instead:

- `village: houses is 90, but three ways have room for 62: fewer houses, another way, or a larger ground.size`
- `keep "church": 14 x 31 m at [48, -70] reaches onto mill-lane: at least 6 m further east, or another place`
- `keep "smithy": no outer door says where its front is: write front, one of north, east, south, west`

A warning: `plots "long-street-r9": no house gets there, the 40 houses end before it`. Styles are checked once, with 200
houses.

## What a host gets

```ts
// formhouse/setting: no three.js, for servers and workers
type Given = { houses?: Record<string, House> } // by the names in the file; ④ also styles
housesOf(setting: Setting): string[] // the files it names
checkSetting(value: unknown, given?: Given): Problem[]
growSetting(setting: Setting, given?: Given): Grown
houseOf(grown: Grown, id: string): House | undefined
describeSetting(grown: Grown, words?: Words): string // for an agent, at most 25 lines: ways, plots, `keep`, free slots
heightAt(grown: Grown, point: P2): number // ③, of what one walks on: ground, way or bridge
placeOf(grown: Grown, id: string): { at: P3; facing: number; size: P3 } | undefined // ③, "square", "church", a plot
wayTo(grown: Grown, from: string, to: string): P3[] // ③

// formhouse/three
type Options = { files?: Record<string, Files> /* by `keep` house */; time?; season?; whole?: string[] /* ids, ③ */ }
buildSetting(grown: Grown, options?: Options): {
  group: THREE.Group // each `keep` house in it is a group with its id as name
  grow(share: number): void // ③ 0: bare ground, 1: all of it
  dispose(): void
}
```

- **Grown houses are drawn as shells**: outer faces only, windows laid onto the wall (as `block.ts` has them for a
  flat's neighbours), dark panes. **`keep` houses are built as houses are**, with what stands outside, without
  furniture. So is a grown one named in `whole`, for close looks.
- **Materials.** Grown houses only have formhouse's own, from one `MaterialLibrary`. A library holds the pictures of one
  house, so `buildSetting` makes one more for each `keep` house. The painted textures are shared anyway.
- **Tints** need no new shader: one mesh for each surface as it is written (`plaster:#efe0b9`), so that mortar keeps its
  color, at most 12 in a style, and one with vertex colors (`PAINT`) for all plain ones.
- **Time and season are the host's**, for the whole place: they replace those in the `scene` of `keep` houses. At first
  there is only a day in summer; ③ brings lit panes and snow for shells. **No lights**: `buildHouse` leaves out the
  `PointLight`s of lamps, what glows still glows.
- **Growing in a film** ③: `keep` first and whole, then the others in their `order`, by walls, frame, openings, roof.
  `grow` sets every piece from `share` alone, so any second in any order looks the same. That takes a `BatchedMesh` a
  surface.
- **In a sandbox** grow where the file is read, hand in `Grown`, and call `finishPainting()` before the first picture.

## Measured

A laptop (Ryzen 7 7840U, Node 24, three.js r188) **busy with other work**: times are for comparing, and differed by a
factor of two and more. "One core" is headless Chromium with SwiftShader, 960 × 540; "chip" its Radeon 780M, 1920 ×
1080. Hills, three ways, a square, no river; the sun has a shadow map of 2048. A film stage does more a picture.

| 40 houses, made by a script without rules, but for the last row | Draw calls with shadows | One core: first, each more | Chip |
| --- | --- | --- | --- |
| built with `formhouse/three`: 353,980 triangles in 4,551 meshes | 7,208 | 7.0 s, 2.4 s | 50 to 115 ms |
| shells, 51,582 triangles | 16 | 2.0 s, 1.3 s | 8 ms |
| shells and 130 of the catalog's trees, 10,206 triangles each | 20 | 6.1 s, 3.9 s | 13 ms |
| shells and 130 plain trees, 332 each | 20 | 2.3 s, 1.4 s | 9 ms |
| **as designed here**, by the rules, 206,000 triangles with ground and trees; under more load | 24 | 2.6 to 7.5 s, 2.1 to 5.3 s | 9 ms |

40 houses take 0.8 to 1.3 s to build, 40 shells 0.2 to 0.5 s, the textures 0.5 s and more. It looks good from above, on
the square and on a slope; from afar shells look better than houses, whose windows show empty rooms.

## Stages

1. **One house on the host's film stage**, host work. formhouse offers `buildHouse`, which can leave out ground,
   furniture and lights: today `buildStructure` always adds 90 m of lawn. *Done* when a house stands there.
2. **A trial village**, to see whether it looks good and is fast: all of the above without a number. The risks are
   houses that look all alike (more masses help, rather than more rules) and the seams: banks, bridges, ways on slopes.
   No river has been tried yet. *Done* when three seeds, each from above, from the square, along a way and at the
   bridge, **convince the people who decide**, with 40 houses, two `keep` houses and 120 trees from less than 1 kB.
   Without `keep` it has at most 250,000 triangles and 40 draw calls with shadows; on an idle machine a picture takes at
   most 5 s, then 2.5 s each on one core, and 16 ms on the chip. Else it ends here.
3. **For films**: `version: 1` with its promise and its tests, and all that is marked ③. *Done* when a film lets the
   village grow, walks a figure from the square to the church, and looks the same at any second.
4. **Styles as data** that a host hands in, `checkStyle` with errors as good as those of houses, a guide for agents.
   *Done* when an agent has made a second style within the vocabulary from the guide alone. A town comes after that.

**Later, and open**: a street without a square, words for places (`beside: bridge`), surfaces that never repeat. The
core doesn't fit those: it works out all facts after each step, too slow for thousands of stones.

## Open questions

1. **Does a wall get an optional field for its timber frame?** In the trial the frame is a `custom` piece before each
   wall: valid, and it looks right, but the beams are 72 % of a house's JSON and stay behind when somebody moves the
   wall. A field would be there for good. Recommended: not for the trial; yes if the village convinces.
2. **Is the same place in years worth keeping old layout code?** Otherwise films that matter need their grown data
   stored. Recommended: yes, from stage 3 on. Exported films are safe either way.
