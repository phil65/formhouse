# Settings: a whole place from a small file

A design; nothing of it is built yet. A **setting** is a place with many houses, a village or a street, grown from some
20 lines, as a backdrop for films that an agent writes. 40 houses as data are 376 kB of JSON; here it names a style and
a seed, sets by hand what matters, and gets a picture and the names of what is there.

Growing things by an ordered list of rewrite rules is the idea of [MarkovJunior](https://github.com/mxgmn/MarkovJunior).
This is no port: our rules match walls, bays and roofs, not colored cells, without inference, Wave Function Collapse or
XML. Most of the saving comes from seeds and from styles written once, not from the algorithm.

## The file

formhouse takes an object, as for a house; reading the file is the host's matter. Here it is YAML:

```yaml
version: 1
seed: 7
style: fachwerk
ground: { hills: 4, river: { along: [[-90, 40], [0, 34], [90, -25]], wide: 7 } }
village: { around: square, houses: 40, ways: [Mill Lane, Church Way, Long Street] }
trees: 120
keep:
  - { id: smithy, house: smithy.house.json, beside: bridge }
  - { id: church, house: church.house.json, on: hill }
plots:
  mill-lane-l3: { seed: 2 } # another house here, please
  long-street-r1: empty
```

Metres and degrees, x east, y north, the middle of the place at `[0, 0]`. Ways have names, since a film speaks of them.
`keep` always names a file: a style shouldn't guess what a church is.

| Field | What it says | Without it |
| --- | --- | --- |
| `version` | how the file is read **and** laid out, see "Seeds and what stays" | needed |
| `seed` | a whole number; another one is another place | 1 |
| `style` | the name of a rule pack, formhouse's own or one the host hands in | needed |
| `ground.size` | metres a side, 100 to 400 | 260 |
| `ground.hills` | how far the highest point is above the middle, 0 to 30 | 0 |
| `ground.river` | `along`: 2 to 12 points of its curve, `wide`: 2 to 20 | no river |
| `village.around` | `square`; `green` (grass and a pond); `street` (one way, houses on both sides) | `square` |
| `village.houses` | how many to grow, 0 to 100, without those in `keep` | needed |
| `village.ways` | the names of 1 to 5 ways; ids come from them (`mill-lane`) | three: `way-1` … |
| `trees` | how many, 0 to 400 | 60 |
| `keep[]` | a house made by hand: `id`, `house` (a file name), and where: `on` (`hill`, `square`), `beside` (`bridge`, `river`, a way, another `keep`), `plot` (its id) or `at` (a point); `facing`: degrees or an id | faces the next way |
| `plots` | by id: `{ seed }` for another house, or `empty` | |

## From the file to the picture

1. `checkSetting(value, given)` → `Problem[]`, as `checkHouse`.
2. The ground → heights on a grid: smooth hills, flat in the middle and along the river, which cuts into it.
3. Ways, from the middle outwards → lines of points, and a `bridge` where one crosses the river.
4. Slots on both sides of the ways and around the square → places a house may have, each with an id and an order.
5. `keep`, in the order of the file → takes the slots it needs; a side way leads to what stands off.
6. The first `houses` free slots become plots, and rules of the style choose mass and ridge for each → a `House` with
   floors, outer walls in bays and a roof.
7. The other rules, on every mass → the same `House`, finished from outside. Then trees where nothing else is.
8. `buildSetting(grown, lib)` → three.js objects.

`growSetting` does 2 to 7. Its result is plain data, so that it can go to a worker or into a sandbox:

```ts
interface Grown {
  ground: { size: number; step: number; heights: number[]; water?: { level: number; along: P2[]; wide: number } }
  ways: { id: string; name: string; line: P2[]; wide: number; surface: Surface }[]
  bridges: { id: string; from: P2; to: P2; wide: number; height: number }[]
  houses: { id: string; at: P2; rotation: number; height: number; base: number; order: number; house: House }[]
  trees: { id: string; at: P2; size: number; rotation: number; order: number }[]
  print: string // a short hash of all of it
}
```

- **A house stays in coordinates of its own.** Roofs are rectangles along the axes, so no house can be turned in its
  data. `at`, `rotation` and `height` put it into the place.
- **A mass is a valid `House`** before the first rule: walls, a room for each floor, a roof, and an attic floor, because
  a window in the gable needs a floor whose wall it is in. If a style fails, a plain house is left, not a hole.
- **The ground knows no houses.** `height` is the highest ground under a house, `base` how far its foundation goes down.
  A slot that falls by more than 1.5 m isn't used. Levelling the ground for each house would look better on steep
  slopes, but then each house changes the ground of its neighbours.
- **Ways are laid out by code, not by rules.** Rules find things that are there; where a way bends is geometry. On the
  scale of the place the rules only decide what stands on a plot.

## The rule core

One function, about 100 lines, for plots and houses, later for surfaces: `grow(rules, things, seed)`. A **thing** has an
`id`, a kind and facts, which are worked out anew after every change:

| Kind | Facts, besides those of what it belongs to |
| --- | --- |
| `plot` | `at` (`way`, `square`, `river`), `number` on its way, `wide`, `deep` |
| `house` | `mass`, `floors` |
| `wall` | `side` (`street`, `back`, `left`, `right`), `floor` (`ground`, `upper`, `attic`), `length`, `material`, `framed`, `windows`, `free` (how far to the next slot) |
| `bay` | `place` (`end`, `middle`, `inner`); `beside` and `under`, what is there: `none`, `window`, `door`, `brace`, `rail` (`beside` must fit on both sides) |
| `roof` | `pitch`, `ridge` (set with the plot: it decides which walls have a gable) |

A **bay** is 1.2 to 1.8 m of an outer wall and holds one thing. It is our cell: openings in bays can't overlap or stick
out of a wall, whatever a rule says. A **rule** finds a kind of thing `where` its facts fit (a value, a list, or `{ min,
max }`) and does one thing to it: `put` something into a bay, `set` a field from a short list, or `add` from a short
list (so far a chimney). `put` only fills empty bays, of a wall the one nearest to its middle, so no window ever takes
the place of a door. `chance` is a share, `most` a number for each house, or for the place where plots are found. No
code and no expressions.

1. Take the first rule in the list that has a match: a thing that fits and that this rule hasn't had yet.
2. Take one of its matches at random, apply the rule, note that it has had this thing. Failed by `chance` counts as had.
3. Begin at the top again. When no rule has a match, it is done.

So the order of the list is the priority: every window below gets one above it before the next one is made.

**It ends, whatever the rules say.** All things are there before the first rule; what `add` makes is nothing that rules
find. Each rule has each thing at most once, so there are at most rules × things steps, with at most 60 rules in a style
and 200 things in a house. Rules that undo each other are harmless, and no time limit is needed.

**Chance is no stream of random numbers.** Every number is a hash of the seed, the rule and the thing; the match taken
"at random" is the one with the smallest hash. In a stream one more rule or window would shift every number after it.
This way all that a change doesn't touch comes out as before.

## A style

Data, the same for all settings that name it. In stage 2 it is an object in the source, not yet part of any file.

```js
export const FACHWERK = {
  slot: { wide: [11, 16], deep: [16, 24], setback: [0.5, 2.5] },
  masses: { // the first one, unless a rule says otherwise; `floors`: how many, with their shares
    house: { wide: [6.5, 9.5], deep: [8.5, 13], floors: { 1: 0.3, 2: 0.7 }, height: 2.5, bay: 1.45, pitch: [48, 56] },
    inn: { wide: [10, 12], deep: [12, 15], floors: { 2: 1 }, height: 2.8, bay: 1.5, pitch: [46, 50] },
  },
  colors: { // one of each for a house
    wall: ['plaster:#f1e7d0', 'plaster:#efe0b9'], roof: ['rooftiles', 'rooftiles:#9a4a38'],
    beam: ['#4a3324', '#3b2a20', '#5a3d2a'], shutter: ['#4f6b4a', '#7b3a32', '#3f5a70'],
  },
  rules: [
    { id: 'inn', find: 'plot', where: { at: 'square', wide: { min: 13 } }, most: 1, do: { set: { mass: 'inn' } } },
    { id: 'gable-to-street', find: 'plot', where: { at: ['way', 'square'] }, do: { set: { ridge: 'from-street' } } },
    { id: 'stone-below', find: 'house', where: { floors: 2 }, chance: 0.5, do: { set: { ground: 'stone' } } },
    { id: 'framed', find: 'wall', where: { material: 'plaster' }, do: { set: { framed: true } } },
    { id: 'door', find: 'bay', where: { side: 'street', floor: 'ground', place: 'middle' }, do: { put: 'door' } },
    { id: 'in-line', find: 'bay', where: { under: ['window', 'door'] }, do: { put: 'window' } },
    { id: 'braces', find: 'bay', where: { framed: true, place: 'end' }, do: { put: 'brace' } },
    { id: 'windows', find: 'bay', where: { free: { min: 2.5 }, beside: ['none', 'brace'] }, chance: 0.75,
      do: { put: 'window', shutters: true } },
    { id: 'long-wall', find: 'wall', where: { length: { min: 5 }, windows: 0 }, do: { put: 'window' } },
    { id: 'rails', find: 'bay', where: { framed: true }, do: { put: 'rail' } },
    { id: 'chimney', find: 'roof', most: 1, chance: 0.8, do: { add: 'chimney' } },
  ],
}
```

A throwaway core with these rules (not the two for plots) ended on 40 houses after 2,240 steps, 56 a house, in half a
second, the same in Node and Bun. One more rule at the top that does nothing visible left all 40 as they were.

**The timber frame** isn't in the house format. In the trial the beams of each side of a house are a `custom` piece that
stands before the wall. That is valid and looks right, but `checkHouse` found the door blocked in all 40 houses (the
piece has to be split there), the beams are 60 % of a house's JSON, and they stay behind when somebody moves the wall.
An optional field of the wall would be better, but it would be there for good, so it waits until the village convinces.

## Seeds and what stays

The dice of a house are the hash of the setting's seed and its plot's id, with its own `seed` in `plots` if it has one.

- **Ids of plots say where they are**: way, side seen from the middle, number of the slot. A slot that is taken or too
  steep leaves out its number; the others keep theirs.
- **Slots don't depend on the number of houses.** All there is room for are laid out, put in an order from the middle
  outwards, and given their mass by the rules, used or not. `houses: 41` is the 40 before and one more.
- **A house knows its slot, never its neighbours**: `free` goes to the edge of the next slot, whether a house is there
  or not. The price: a wall towards an empty plot has no more windows than others.
- **A new `keep`** takes the slots it needs, and as many houses come at the end of the order. **A new way** at the end
  of the list takes the slots it crosses, and a rule with `most` may choose another plot. A renamed way gets other
  houses. Seed, ground, `around` and style change everything.

**Same file, same place, also in years.** Files outlive versions, and a film has cameras between these houses.

- `version` stands for the format and for steps 2 to 7. A change that would move anything in old files is a new
  `version`, and the old code stays. A released style never changes; a better one gets another name.
- Tests hold the `print` of a few files, in Node and in Bun. When one changes, that is a new version or a mistake.
- **How it is drawn isn't promised**: textures and windows may get better, where they are stays. In stage 2 nothing is
  promised, so its files say `version: 0`.
- Lengths are rounded to 1 mm and angles to 0.01° before anything is decided by them, because `Math.sin` and its like
  differ in the last digits between engines: the trial village had other coordinates in Node than in Bun, once rounded
  the same.

**From backdrop to house.** `houseOf(grown, 'mill-lane-l3')` gives the `House`; when somebody has worked on it, `keep`
with `plot: mill-lane-l3` takes it back. The inside is still to be made: it has one room a floor and no stairs.

## Checks

`checkSetting` finds everything at once, as `Fault`s with the thing and the field. Errors say what to write instead:

- `style: there is no "fachwerck"; did you mean "fachwerk"?`
- `village: houses is 90, but three ways have room for 62: fewer houses, another way, or a larger ground.size`
- `keep "smithy": beside "bridge", but no way crosses the river: let it pass nearer to [0, 0], or write beside: "river"`
- `keep "church": 14 x 31 m, and no hill has a spot that falls by less than 1.5 m: lower ground.hills, or write at`
- `keep "smithy": the file "smithy.house.json" is missing`

A warning: `plots "long-street-r9": no house gets there, the 40 houses end before it`. Styles are checked when they are
made, not when they are used: a test grows 200 houses with each, and `checkHouse` must have nothing against them.

## What a host gets

```ts
// formhouse/setting: no three.js, for servers and workers
type Given = { houses?: Record<string, House>; styles?: Record<string, Style> } // houses by the names in the file
housesOf(setting: Setting): string[] // the files it names
checkSetting(value: unknown, given?: Given): Problem[]
growSetting(setting: Setting, given?: Given): Grown
// for an agent, at most 25 lines: the ways with their length, direction and plots, bridges, `keep`, hills, free slots
describeSetting(grown: Grown, words?: Words): string
houseOf(grown: Grown, id: string): House | undefined
heightAt(grown: Grown, point: P2): number // of what one walks on: ground, way or bridge
placeOf(grown: Grown, id: string): { at: P3; facing: number; size: P3 } | undefined // "square", "church", a plot
wayTo(grown: Grown, from: string, to: string): P3[] // along the ways

// formhouse/three
buildSetting(grown: Grown, lib: Materials, options?: { whole?: string[] }): {
  group: THREE.Group // without lights, they are the host's
  ground(x: number, z: number): number // as heightAt, in the coordinates of three.js
  grow(share: number): void // 0: bare ground, 1: all of it
  dispose(): void
}
```

**Growing in a film.** The village grows in the `order` of its slots, `keep` first, each house by walls, frame,
openings, roof. `grow` sets the matrix of every piece from `share` alone, so any second in any order looks the same;
nothing is built then.

**In a sandbox.** Grow where the file is read, for instance on a server, and hand in `Grown`: then an agent's picture
and the exported film come from the same data. Call `finishPainting()` before the first picture, since a page paints
textures between frames. One shadow map of 1024 for a whole village has 19 cm a texel: a shot should have shadows only
around what it shows.

## Measured

Half-timbered houses like those above, but by a script without rules, some 70 beams each, no furniture; hills, three
ways, a square; one sun, a shadow map of 2048. A laptop (Ryzen 7 7840U, Node 24, three.js r188) **busy with other work**
(load 4 to 27, 16 threads): times are for comparing, and differed by a factor of up to two. "One core" is headless
Chromium with SwiftShader, 960 × 540; "chip" its Radeon 780M, 1920 × 1080. A film stage does more a picture than this
plain scene.

| | Build | Triangles | Meshes |
| --- | --- | --- | --- |
| one house with `formhouse/three` | 25 to 70 ms, the first 1.1 s with textures | 11,000 | 130, 21 materials |
| 40 varied ones | 0.8 to 1.3 s | 353,980 | 4,551, 35 materials |
| 40 shells (below) | 0.2 to 0.5 s | 51,582 | 6 |

| A picture | Draw calls with shadows | One core: first, each more | Chip |
| --- | --- | --- | --- |
| 40 houses as they are | 7,208 | 7.0 s, 2.4 s | 50 to 115 ms |
| merged by material | 75 | 6.6 s, 2.2 s | 10 to 17 ms |
| 40 shells | 16 | 2.0 s, 1.3 s | 8 ms |
| shells and 130 of the catalog's trees | 20 | 6.1 s, 3.9 s | 13 ms |
| shells and 130 plain trees | 20 | 2.3 s, 1.4 s | 9 ms |

- **It looks good**, from above and at eye level on the square, with the textures there are. From afar the shells look
  better than the houses: through real windows one sees that the rooms are empty.
- **A second, plain build, the shell**: 8,686 of a house's 11,000 triangles are openings, with handles and sashes nobody
  sees. The shell has outer faces only, windows laid onto the wall (as `block.ts` has them for a flat's neighbours) and
  dark panes: a seventh of the triangles, from the same `House`. Merging alone hardly helps where a processor draws.
- **One `BatchedMesh` a material**, tints in the vertices. Its pieces keep their own matrices, which `grow` needs;
  merged meshes have none, and instances would have to be equal houses.
- **A plain tree** of some 330 triangles: the catalog's has 10,206, and 130 of them cost more than all houses.
- **No switching by distance**, it would pop within a shot. A house the camera comes close to is named in `whole` and
  built as houses are, like every `keep`. Each costs as much as seven shells.

## Risks

- **All alike**: one style with ten rules may look like a housing estate. More masses help there, not more rules.
- **The seams**: slopes, foundations, banks and bridges make such places look cheap. The trial had no river or bridge.
- **A film's cost**: with 24 looks a frame, 24 seconds take that chip some three minutes, by calculation.
- **Code in a page**: 178 kB more, 62 kB compressed, if all that builds houses comes along.

## Stages

1. **One house on the host's film stage**, host work. formhouse offers a call for it, `buildHouse` without the ground:
   today `buildStructure` always adds 90 m of lawn, and each host puts in the objects itself. *Done* when a house stands
   there beside something else.
2. **A trial village**: `version: 0`, `fachwerk` in the source, only `around: square`, a day in summer. *Done* when
   - a file under 1 kB gives 40 houses, a river with a bridge, three ways, two `keep` houses and 120 trees;
   - without `keep` it has at most 150,000 triangles and 30 draw calls with shadows, and is there in 1.5 s on one core;
   - in the scene measured above a picture takes at most 4 s, then 2 s each on one core, and 16 ms on the chip;
   - tests show the same `print` in Bun and Node, all other houses unchanged by `houses: 41`, by a `seed` in `plots` and
     by one more `keep`, and 200 grown houses that `checkHouse` has nothing against;
   - **three seeds, each from above, from the square and along a way, convince the people who decide.** Else it ends
     here, and `buildHouse`, the shell and the plain tree remain.
3. **The style language**: `styles` handed in, `checkStyle` with errors as good as those of houses, a guide for agents,
   `version: 1` with its promise. *Done* when a second, clearly different style is data only, without a change to the
   core, and an agent has made a third from the guide alone.
4. **Surfaces** that never repeat, with the same core. *Done* when a wall of 12 m shows no repetition from 5 m away, and
   the first picture on one core takes at most 1 s more.

## Open questions

1. **Does a wall get a field for its timber frame?** Recommended: not for the trial; yes if the village convinces.
2. **Is the same place in years worth keeping old layout code?** Otherwise places change with formhouse, and films that
   matter need their grown data stored. Recommended: yes, from stage 3 on. Exported films are safe either way.
3. **`setting` as the word**, in the entry and in names of files? Recommended: yes, but never "settings" (preferences to
   everybody else) nor `Place` (in formhouse where furniture goes).
