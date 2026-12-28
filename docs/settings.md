# Settings: a whole place from a small file

A **setting** is a village grown from some 5 to 15 lines, as a backdrop for pictures and films. Its 40 houses as data are 610 kB
of JSON; the file names a style and a seed, says how many, and gets a place and the names of what is there. **A first version is
built** (`src/setting`, `src/build/setting`): one style, a square, ways, hills, houses, trees. It is a trial. What is not built is
under [Later](#later).

The idea of an ordered list of rewrite rules is from [MarkovJunior](https://github.com/mxgmn/MarkovJunior). This is no
port: our rules match walls, bays and roofs, not colored cells. Most of the saving comes from seeds and from styles
written once.

## The file

formhouse takes an object, as for a house; the host reads the file, here YAML. Metres and degrees, x east, y north; a
paved square lies around `[0, 0]`, the ways lead out from it.

```yaml
seed: 7
style: fachwerk
ground: { size: 340, hills: 4 }
village: { houses: 40, ways: [Mill Lane, Church Way] }
trees: 120
plots:
  mill-lane-l3: { seed: 2 } # another house here, please
  square-2: empty
```

| Field | What it says | Without it |
| --- | --- | --- |
| `version` | 0: a trial | 0 |
| `seed` | a whole number; another one is another place | 1 |
| `style` | `fachwerk` | needed |
| `ground.size`, `.hills` | metres a side, 100 to 400; how far the highest point is above the square, 0 to 30 | 340, 0 |
| `village.houses` | how many, 0 to 100 | needed |
| `village.ways` | the names of 1 to 5 ways, up to 60 letters each; ids come from them: `Mühlgasse` is `muehlgasse` | three: `way-1` … |
| `trees` | how many, 0 to 400 | 60 |
| `plots` | by id: `{ seed }` for another house, or `empty`: then one more comes at the end; 200 at most, no place has more plots | none |

Two ways with the same id, or one with the id `square`, are an error.

**No promise over time.** The same file gives the same place in every engine, but only within one release: a later one may lay it
out differently, and no old layout code is kept. Who needs a place to stay keeps what has grown.

## From the file to the picture

1. Hills on a grid, flat at the square. Around the square are ten places, 36 degrees apart; the ways take the 1st, 5th, 9th, 3rd
   and 7th of them, in the order of the file, and wind out to the edge. So one more way takes one place and moves no other way.
2. **Plots**: the other places around the square, and both sides of the ways. Each has an id and an order.
3. The first `houses` of them that aren't `empty` get a house, all by themselves: the style makes a `House` of what it hears
   about the plot, and a seed.
4. Trees where nothing else is: an old one on the square, some behind the houses, the others in small woods.

`growSetting` gives all of that as plain data (`Grown`: `ground`, `square`, `ways`, `plots`, the `next` one to get a house, `houses`, `trees`), `buildSetting`
makes three.js objects of it.

- **A house stays in coordinates of its own.** Roofs are rectangles along the axes, so no house can be turned in its
  data. `at`, `rotation` and `height` put it into the place. Its front is in the south.
- **Every plot is level**, as high as the way before it, and runs into the slope within 3.5 m; where that
  is more than 1.5 m off the hill there is no plot: steep hills have room for fewer houses. Used or not, all plots are level, so
  the ground doesn't change with the houses.

## A style

What the layout and the picture know of a style is `src/setting/style.ts`: how much room its houses need, and one function

```ts
house(plot: PlotFacts, seed: string): House
```

with the plot's id, whether it is at the square or a way, its number, the room there is, and how far the next plot is on each side.
No house knows another one, so none changes another. `buildSetting` knows no style either: it draws the `House`.

**`fachwerk`** has four bodies: a house with its gable to the street, a broad one with its eaves to the street, a barn, and one inn
at the square. A body is walls in **bays**, some 1.5 m wide, each of which holds one thing. An ordered list of rules
(`fachwerk/look.ts`) fills them:

```js
{ id: 'door', find: 'bay', where: { side: 'street', floor: 'ground', place: 'middle' }, do: { put: 'door' } },
{ id: 'windows', find: 'bay', where: { free: { min: 2.2 }, beside: ['none', 'brace', 'door'] }, chance: 0.75, do: { put: 'window' } },
```

A rule finds a kind of thing (`plot`, `house`, `wall`, `bay`, `roof`) `where` its facts fit (a value, a list, or
`{ min, max }`), perhaps by a `chance`, and does one thing: `put` something in, or `set` a fact. `grow` in `rules.ts` runs them:

1. Take the first rule in the list that has a match: a thing that fits and that this rule hasn't had yet.
2. Take one of its matches at random, apply the rule, note that it has had this thing. Failed by `chance` counts, too.
3. Begin at the top again. When no rule has a match, it is done.

- **`put` only matches where the thing fits**: an empty bay, for a window one high enough under the roof; of a wall it
  takes the fitting bay nearest to the middle. So no style can put a window in a door's place.
- **It ends, whatever the rules say.** No rule makes a thing, and each has every thing at most once.
- **Chance is no stream of random numbers**, in which one more rule would shift every number after it. Every number is a
  hash of the seed, the rule and the thing; the match taken "at random" is the one with the smallest hash.

Of 4,000 houses `checkHouse` had nothing against any.

## Seeds and what stays

The dice of a house are the hash of the setting's seed and its plot's id, or of its own `seed` in `plots`. Ids say where
a plot is: the way, the side seen from the square, the number (`mill-lane-l3`), and `square-1` onwards.

- **More houses**: `houses: 41` is the 40 before and one more, at the end of the order, which runs from the square outwards. A
  tree in its garden may go; another one comes elsewhere.
- **Another `seed` in `plots`** changes that house.
- **A new way** at the end of the list takes its place at the square and the plots it crosses. A renamed one has other houses.
- **Same place in every engine**: `Math.sin` and `Math.hypot` differ in the last digits between them, so lengths are
  rounded to 1 mm before anything is decided by them. A test compares Node and Bun.

## Checks

`checkSetting` finds everything at once, as `Problem`s with their path, like `checkHouse`. Errors say what to write instead:

- `village: houses is 90, but 3 ways have room for 62: fewer houses, another way or a larger ground.size than 340`
- `"keep" is not there yet: houses made by hand can't be put into a place yet. Leave it out`

A warning, since another seed moves plots: `plots "church-way-r15": no house gets there, the 40 houses end before it`.

## What is drawn

- **Shells**: outer faces only, windows laid onto the wall, dark panes. They take every house of one block under one roof of any
  type; timber made of plain boxes becomes beams, other things outside are built as in a house. A house of another shape (wings,
  several roofs, a flat in a building), or one with skylights, solar panels, lights along its roof, terraces or paths (`zones`), is
  built whole, without its lawn; zones lie as high as its plot, also where the hill goes on beside it. What a house brings as
  `materials` (photos, patterns) isn't shown yet: a library has the pictures of one house.
- **One mesh a surface** as it is written (`plaster:#efe2bf`), and one with vertex colors for everything plain.
- **Light, sky, haze, time and season are the host's.** Shells know only a day in summer.
- The ground goes on for 280 m beyond the edge of the place, for the haze to end it.

## Measured

40 houses, two ways, 120 trees, hills of 4 m; Ryzen 7 7840U, **with other work on it** (load 7 to 10), so times are for comparing.

| | |
| --- | --- |
| Growing; textures; building | 0.3 to 0.4 s; 0.6 to 0.8 s once; 0.7 to 0.9 s |
| Triangles, without the pass for shadows | 214,000: ground 66,000, houses 100,000, trees 38,000, ways 10,000 |
| Draw calls with shadows | 32 |
| A picture on the chip (Radeon 780M, 1920 x 1080): first, then | 0.6 to 0.7 s, 15 to 20 ms |
| A picture on SwiftShader, 960 x 540: first, then | 4.5 s, 0.7 s |

## Later

- **Houses made by hand** (`keep`): in a plot or at a point, with their front to the way.
- **A river** with banks and one bridge.
- **For films**: growing house by house, a place by its name for a camera, a way from one to another, lit panes, snow.
- **Other styles**, from a host: as data in the vocabulary above, or as something else that makes a `House` of a plot.
- **A promise over years**, with a `version` that also stands for the layout. Not needed for now.
- A street without a square, words for places (`beside: bridge`), surfaces that never repeat.

## Open question

**Does a wall get an optional field for its timber frame?** The frame is a `custom` piece before each wall: valid, and it looks
right, but it is most of a house's JSON (some 11 of 15 kB) and stays behind when somebody moves the wall or puts a window into
it. The beams also have to know the thickness of the wall and of the slab above to meet at the corners and floors. A field would be
there for good. Undecided until people have worked with it.
