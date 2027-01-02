# Sceneries: a whole place from a small file

A **scenery** is a village, a [city](#a-city) or a [street network](layouts.md) grown from some 5 to 15 lines, as a backdrop for pictures and films. Its 40 houses as data are 610 kB
of JSON; the file names a style and a seed, says how many, and gets a place and the names of what is there. **A first version is
built** (`src/scenery`, `src/build/scenery`): styles, a square, ways, hills, kinds of ground, water, houses, trees, and what is around them. It is a trial. What is not built is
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
options: { walls: white, pitch: 56 }
ground: { kind: heath, size: 340, hills: 4 }
village: { houses: 40, ways: [Mill Lane, Church Way] }
trees: 120
outside: { square: well, lamps: false }
look: { values: { wood: '#7a2f24', roof: ['#2f6f8f', '#b8432f'] } }
changes:
  mill-lane-l3: { seed: 2 } # another house here, please
  square-2: none
```

| Field | What it says | Without it |
| --- | --- | --- |
| `version` | 0: a trial | 0 |
| `seed` | a whole number; another one is another place | 1 |
| `style` | `fachwerk`, one that comes along, or a program the host knows by this name: [below](#a-style-as-a-program) | needed |
| `options` | what the style has to set, by name: [below](#options-of-a-style) | its defaults |
| `ground.kind`, `.color` | what the place lies on, `beach` or `snow` for instance; its color as `#rrggbb` in the place of the kind's own: [below](#the-ground) | what the style proposes, else `meadow` |
| `climate` | what grows here and how densely, the trees people plant and the color of the grass. See [Climates](#climates) | the ground decides |
| `ground.unpaved` | `true`: streets and squares are of earth, not of stone, as in a gold rush town | stone, but for the lanes of a village |
| `ground.horizon` | `hills`, `mountains` or `mesas` far beyond the edge | nothing |
| `ground.size`, `.hills` | metres a side, 100 to 400; how far the highest point is above the square, 0 to 30 | 340, 0 |
| `water` | `sea`, `river` or `lake`, or several with a side or a name, `{ sea: south, river: Mill Brook }`; or `none`: [below](#water) | what the look or the style proposes, else a sea on a `beach` and nothing elsewhere |
| `village` | houses around a square and along winding ways | choose one of `village`, `city` and `layout` |
| `layout` | [an old town, a canal city or a drawing of the streets](layouts.md) | |
| `village.houses` | how many, 0 to 100 | needed |
| `village.ways` | the names of 1 to 5 ways, up to 60 letters each; ids come from them: `Mühlgasse` is `muehlgasse` | three: `way-1` … |
| `city` | blocks of houses between straight avenues and streets: [below](#a-city) | |
| `trees` | how many trees and shrubs, 0 to 400, or [how they look](#trees) as well | what suits the ground: 60 on a meadow |
| `outside` | what is around the houses: a fountain, stalls, lamps, signposts, an avenue, gardens, fields, boats, and in a city traffic lights, cars and things on the pavements; or `none`: [below](#around-the-houses) | what suits the ground |
| `landmark` | a style for a site in a layout, in a village or in a city park, such as `lighthouse` or `playground`: [landmarks](#landmarks) | none, a small park |
| `look` | what the style and all pieces in the houses hear, or the name of a JSON file with that: [looks](programs.md#looks) | none |
| `changes` | by the id of a plot what is different there, or `none`: then one more house comes at the end; by that of a way or a block for [all of its houses](#districts); or by the id of a thing outside; 300 at most: [below](#changes-by-hand) | none |

Two ways with the same id, or one with the id `square`, are an error.

`SCENERY_SCHEMA` has the same as a JSON Schema, made from the table the checks use (`fields.ts`): ranges, defaults and a line for each
field. `village.houses` has no default, for the file must say it, and `seed` no upper end.

**No promise over time.** The same file gives the same place in every engine, but only within one release: a later one may lay it
out differently, and no old layout code is kept. Who needs a place to stay keeps what has grown.

## From the file to the picture

1. Hills on a grid, flat at the square. Around the square are ten places, 36 degrees apart; the ways take the 1st, 5th, 9th, 3rd
   and 7th of them, in the order of the file, and wind out to the edge. So one more way takes one place and moves no other way.
   [Water](#water) comes next, where it takes the fewest plots; hills and ways make room for it.
2. **Plots**: the other places around the square, and both sides of the ways. Each has an id and an order.
3. The first `houses` of them that aren't `none` get a house, all by themselves: the style makes a `House` of what it hears
   about the plot, and a seed.
4. Trees where nothing else is, by the kind of ground: an old one on the square, some behind the houses, the others in small woods.
5. What is [around the houses](#around-the-houses), last of all, so that nothing before it depends on it.

`growScenery` gives all of that as plain data (`grown`: `ground`, `water` if there is any, `square`, `ways`, `plots`, the `next` one to get a house, `houses`, `trees`, `outside`), `buildScenery`
makes three.js objects of it.

- **A house stays in coordinates of its own.** Roofs are rectangles along the axes, so no house can be turned in its
  data. `at`, `rotation` and `height` put it into the place. Its front is in the south.
- **Every plot is level**, as high as the way before it, and runs into the slope within 3.5 m; where that
  is more than 1.5 m off the hill there is no plot: steep hills have room for fewer houses. Used or not, all plots are level, so
  the ground doesn't change with the houses.

## A city

```yaml
seed: 7
style: downtown
city: { avenues: [Park Avenue, 5th Avenue, Lexington Avenue, 3rd Avenue], streets: 4 }
water: { river: Hudson }
changes:
  3rd-avenue: { from: brownstone, look: { values: { walls: '#d9b48a' } } } # a whole way
  block-1-2: { from: warehouse } # a block
  block-3-3: none # a park
  block-2-1-s3: { seed: 4 } # one plot
```

`city` in the place of `village` is a grid: straight ways that cross at right angles and go on from edge to edge, with asphalt, lanes, pavements and crossings. `city: {}` is one.

Every style can be one. Three are made for it, and go together as districts: `downtown` has the towers, high in the middle and with 4 to 6 storeys at the edge, `brownstone` rows of town houses to live in, `warehouse` lofts and
depots of bricks.

| Field | What it says | Without it |
| --- | --- | --- |
| `city.avenues` | they run from south to north, told from the west: 2 to 6 names, or only how many | 4: `1st Avenue`, `2nd Avenue` … |
| `city.streets` | they run from west to east, told from the south: 2 to 8 names, or only how many | 4: `1st Street` … |
| `city.houses` | how many, 0 to 100, from the middle outwards | one on every plot, up to 100 |
| `city.outskirts` | metres beyond the last ways in which it [thins out](#the-edge-of-a-city), 0 to 160 | 110 |

- **Blocks are what lies between the ways**: 4 avenues and 4 streets are 3 x 3 of them, `block-1-1` in the south-west, `block-3-1` in the south-east.
  2 avenues and 2 streets would be the square alone, which is an error.
- **The one in the middle is the square**, paved, around `[0, 0]`, with what [`outside.square`](#around-the-houses) says. With an even number of blocks it is the one before the middle.
- **Plots** stand wall to wall around their block, two rows back to back. Those at its east and west end look at the avenues and have the corners. `block-2-1-s3` is the 3rd
  one on the side `s` (`s`, `e`, `n`, `w`) of the block in column 2 and row 1, from the left as one sees it from the way.
- **How large a block is** comes from the [`room`](#a-style-as-a-program) of the style: twice as deep as a house, or a little more until houses fill its ends, and up to 110 m long. It gets shorter
  until the grid fits on the ground and there is a house for each plot, so more avenues are shorter blocks. The shortest one has houses at both ends and one between them. Where that doesn't fit either, the
  error says how large `ground.size` has to be. With more than 100 plots the last ones stay empty, and a warning says so unless `city.houses` does.
- **Measures**: an avenue is 11.5 m from kerb to kerb, a street 7.7 m, a pavement 3.5 m. Houses begin where the pavement ends. The ways lie 14 cm below it, and come up beyond the last blocks.
- **The ground** gives its tint to asphalt and pavements: `groundSurfaces(grown.ground, grown.city)` has them, with `walk` for the pavements and `middle` and `lines` for what is painted on the ways. In snow they are half covered.
- **Hills** are a third as high between the houses as around them, so that the rows stay whole; from some 15 m on a few plots are too steep.
- **Water** lies beside a city, never in it: the grid gets a little smaller for it. Every way over a river has a bridge of stone as wide as it is; the ways that lead to a sea end at its shore.
- **In its streets** there are traffic lights where ways cross, green along the avenues, parked cars and some on their way, hydrants, mailboxes, bus stops and newsstands. `signals`, `cars` and `pavements` of
  [`outside`](#around-the-houses) say it otherwise. Cars drive on the right and stand on no crossing, before no front door and not where a way is steep.
- **Around the houses** there are lamps and trees on the pavements, none at a crossing, no fields, and no hedges: `gardens` is `open`. The file may say otherwise. Without a word about `trees`, parks and the square have some of their own on top.

**As data** it is `grown.city`, which a village doesn't have: `bounds`, as far as there are pavements; `crossings`, each a box from kerb to kerb; and `blocks` from kerb to kerb, with `walk`, how wide their pavement is, and
`is: 'square'` or `'park'`. A plot has its `block` as well as its `way`. Ways have `through: true`, for they come from beyond the edge. All else is as in a village: `standAt` stands on the pavements and on the asphalt below them.

### The edge of a city

Beyond the last ways a city goes on for `city.outskirts` metres, lower and looser: houses of one to four storeys with a drive and a garden, sheds with a yard, car parks, further out ever fewer of them between trees and, on a meadow, fields. Those of `outside: { fields: true }` lie further out still, if there is room for them.
A narrow lane leads around it from way to way, and the ways go on through all of it into the country.

- **What stands there comes by itself**, at no cost for growing: no style is asked. Its walls and roofs are those of the houses in the nearest block, so each [district](#districts) has an edge of its own; under flat roofs a shed is of metal, else a
  barn of planks. Beside tents there are only car parks.
- **It leaves out** water and its banks, slopes that are too steep, and what would stand in the hills of a `horizon`. Beside a park it is green. Where more than half of the plots of a block are empty the city ends there, without a belt.
- **It moves nothing**: plots, houses and ways are the same with every `outskirts`. It also lies beyond the edge of the ground, so `ground.size` needn't be larger for it.
- **`0`** is open land right behind the last pavement. Below some 70 there is only the row of houses at the last way, without the lane.
- **`changes`** can name the cars there, `outskirts-car-12`, as those in the streets: they are a fifth of all `cars`. Nothing else has an id for that; no host finds these houses in `houses` or `plots`.

**As data** it is `grown.city.outskirts`, only there where there is some: `lots`, each a box with its front in the south at rotation 0, a `kind` (`house`, `shed`, `parking`, `green`, `field`) and what is `paved`; `lanes`, `walks` beside the ways, and
`houses`, which are like those of plots. `standAt` stands on all that is paved.

## Districts

`changes` may name a whole way, or in a city a block. What it says goes for all houses there:

```yaml
changes:
  mill-lane: { from: harbour, look: { values: { walls: '#8a4b3a' } } }
  church-way: none
```

- **It takes** `from`, `options`, `look`, `seed`, `garden`, `wishes` and `use`, or `none`. `name`, `house` and `changes` are for one house. What is wrong is told once, not for each house.
- **The inner one is laid over the outer one**: the scenery, the way, the block, the plot. Options and looks are laid over each other one by one, of the others the innermost counts. With another `from`
  the options begin anew: those of one style say nothing to another. A finished `house` on a plot takes nothing from its way and its block.
- **The plots are as large as the style of the district wants them**, along the way and in the block; the others of a village stay where they are, as far as they don't meet these. In a city the
  whole row of blocks gets as deep as the deepest of them. (`from` at a single plot leaves it as large as it is.)
- **`none` on a way** leaves its plots empty. **On a block** it is a park: grass, trees, a path and benches (`block-3-3-bench-1`). A plot in it that says something, `block-3-3-s2: { seed: 2 }`, gets its house
  all the same; then the block is no park.
- `growScenery` tells what is wrong with a district of a style that only the host knows; `checkScenery` can't, for it needs its `room`.

## The ground

One word makes a beach or a winter of a place: `ground: { kind: beach }`.

| Kind | Ground, and patches in it | Ways, square | What grows there, and how much when the file doesn't say |
| --- | --- | --- | --- |
| `meadow` | grass | gravel, paving | round trees and firs, an old linden on the square; 60 |
| `beach` | sand, with more and more dry grass away from the square | trodden sand, pale paving | pines like umbrellas, palms behind the houses, low tufts; 90 |
| `heath` | dry grass, bare earth | sand, paving | heather and other shrubs all over, a few pines and firs; 260 |
| `desert` | sand, darker earth | hard sand, sand-colored paving | a few palms and tufts; 24 |
| `snow` | snow, a little old grass | trodden snow | bare trees, firs with snow; 60 |

- **No house, way or hill moves with it**, only the trees are others. A place on a meadow is what it was before there were kinds.
- **Who says it**, the strongest first: the file (`ground.kind`); an option of the style called `ground`, if it has one, as the scenery or a look
  sets it; the name `ground` in the look of the scenery, also where an option of that name means something else; what [the style](#a-style-as-a-program) proposes (`coast` a beach); else it is a meadow. A look may
  have a color under that name instead. The looks of single houses say nothing about the ground.
- **`color`** is the ground's; ways and patches of the same material get a darker shade of it.
- In `snow` the houses are drawn as in winter, with snow on their roofs, except on those steeper than 58 degrees. In the data they stay in summer, so a
  frozen house has no winter in it.
- Beyond the edge all but the meadow have low hills, with gaps for the ways: the horizon is no ruler. `heightAt` knows them.
- **`horizon`** is what one sees far away: `hills` in the color of the ground, `mountains` with snow, or `mesas`. Nothing without the word. They stand 125 to 300 m beyond the edge, only to look at: `heightAt` doesn't
  know them. A way of a village goes on through a pass, and there are none where a river or the sea is. In three.js they are meshes named `horizon-1` to `horizon-3`, the nearest first, some 6,000 triangles; the scene's fog leaves them alone, for they are
  hazy by themselves (`Materials.far`). The camera has to see far enough: half of `ground.size` and 300 m beyond its own distance to the square.
- **For hosts that draw by themselves**: `groundSurfaces(grown.ground, grown.city)` has the four surfaces, and those of a [city](#a-city), and as `path` the one of the paths to the doors, which is that of the ways or of the square. Each mesh has the name of its surface as
  that of its material, and each surface has a color without its texture (`surfaceColor`). Patches are a mesh of their own, 2 cm above the
  ground, cut out along their edges and around terraces. `Materials` may have `fading(surface)`, as `MaterialLibrary` does: then they begin softly.
- **For somebody who walks there**: `standAt(grown, [east, north])` is how high one stands at a point of the plan, on the square, on a way or
  on the ground, for every kind of ground and beyond its edge. Houses, their steps and their terraces are not in it. `heightAt` is the bare ground.

## Climates

Add just `climate: mediterranean` to a place for olives, umbrella pines and cypresses. A climate goes with any style or
ground so that the same village can stand by the sea or up in the mountains. It leaves the streets, houses, water and
weather alone. Without it the ground keeps its trees. A file can also name a species by itself.

| Climate | Plants | In the wild | By water / on slopes | Square / avenue | In a field |
| --- | ---: | --- | --- | --- | --- |
| `temperate` | 145 | oak, maple, birch, cherry, poplar, fern | willow / spruce | oak / maple | cherry |
| `mediterranean` | 112 | olive, stone-pine, cypress, agave | poplar / stone-pine | stone-pine / cypress | olive |
| `boreal` | 230 | spruce, birch, larch, juniper | birch / spruce | birch / birch | |
| `alpine` | 165 | spruce, larch, maple, juniper | maple / larch | larch / spruce | |
| `tropical` | 260 | palm, bamboo, baobab, fern | bamboo / palm | palm / palm | |
| `arid` | 46 | saguaro, acacia, baobab, agave | palm / saguaro | acacia / palm | |
| `steppe` | 86 | acacia, poplar, olive, tussock | willow / acacia | poplar / poplar | |

```yaml
climate: temperate
trees: { count: 100, species: { oak: 3, birch: 1 }, square: maple, orchard: cherry, season: spring }
outside: { avenue: poplar, fields: true }
```

- `trees.count` includes shrubs, the square and orchards. By default a beach gets 72% of the table's number and a desert 40%.
  Parks and suburbs can add to it. There may be less room than that. Trees along ways are extra.
- `trees.species` takes one name or relative weights above 0 and up to 100 each. This mix replaces the preferences for banks
  and slopes too, supplies the square and leaves out shrubs and rows unless asked for. `square` and `orchard` each take a
  species or `none`. With at least 16 plants and room in the first field, up to a quarter go into rows five metres apart.
- `trees.single` is the chance of keeping a spot outside the woods, `trees.shrubs` the share of low plants, both from 0 to 1.
  `trees.brush` names those plants, one of `fern`, `juniper`, `agave`, `tussock`. Some take shelter by walls facing east,
  assuming a wind from the west.
- `trees.season` brings cherry blossom in `spring`, green leaves in `summer` (the default) and gold even on larches in
  `autumn`. Snow brings winter. The grass on meadow and heath changes color in autumn unless given a color of its own.

Species grow from a few measures such as the height of the first fork, the angle of a limb and the spread of a crown.
In `buildScenery(grown, lib, { treeFocus: [east, north] })` give the camera's place on the plan. Up to eight trees within
28 m get more detail, nearest first. This is decided at build time, by default around the square. Use `false` for a distant view.
With 200 plants in a village of 20 houses (seed 7, 240 m, `outside: none`), the seven climates took 54,056 to 80,716
triangles in one or two draw calls for the plants, against 159,918 in twelve with `leafy`, before shadows.

## Trees

A house can use the same species on a `tree` object. For example, a birch outside the front door can be
`{ "id": "birch", "type": "tree", "species": "birch", "position": [3, -4], "rotation": 0 }`.
The species sets the natural diameter and height. Give `size` as width, depth and height in metres to fit the crown to a spot.
The object id varies the branches. The house season sets autumn color and winter snow. Leave out `species` for the
usual catalog tree. For a stone pine, use `type: "tree"` and `species: "stone-pine"`.

```yaml
trees: 60 # or with more to say:
```

```yaml
trees: { count: 60, kind: leafy, season: autumn }
```

- **`kind`** selects the old shapes even in a climate, wherever no species is named. `simple` ones are balls and cones. `leafy` ones have crowns of leaves on the round trees, the old linden and the firs, along the ways as well. Pines, palms and shrubs stay as they are.
- **`season`**: `autumn` makes round trees and the linden yellow, red and brown, whatever their kind; firs stay green. In `snow` it is winter: all trees are the bare and white ones of that ground.
- No tree moves with either, and each keeps its shape and its color when there are more of them.
- **In three.js** a crown is some 300 cards that turn to the camera, set up once for all trees of a shape: 6 shapes at most, two draw calls each, some 700 triangles a tree more than a simple one. The leaves and what throws their shadows
  come from `Materials.leaves()`. Their geometry is of use only with these: who draws by themselves leaves the method out, and gets simple trees. A host that swaps materials has to leave them alone.

## Water

```yaml
water: river # or sea, lake, none
```

```yaml
water: { sea: south, river: Mill Brook, lake: true } # all there is, each at most once
```

| Field | What it says | What comes of it |
| --- | --- | --- |
| `sea` | `true`, or `north`, `east`, `south`, `west` | A sea on this side, on to the horizon; with `true` on the side where it takes the fewest plots. A way that leads there ends at the shore in a jetty |
| `river` | `true` or its name | A river that winds past the houses at the square from one edge to another, or into the sea, some 7 to 13 m wide. Each way that crosses it has a bridge |
| `lake` | `true` or its name | A lake between two ways, some 25 to 45 m across; frozen on `snow`: one can stand on it |

- **Who says it**, the strongest first: the file; the name `water` in the `values` of the scenery's look; [the style](#a-style-as-a-program) (`harbour` a sea); the
  ground: a `beach` has a sea. The first of them says all of it: with `water: river` a beach has no sea. A look may have a color under that name
  instead: then the water that is there is tinted.
- **Without water a place is what it was**, to the last bit. With it there are other plots, so houses and ways may be elsewhere, and there is room for fewer. Too many houses are
  an error that says so. A river or a lake the file asks for and that has no room is an error, too: a lake needs a place of some 160 to 200 m, a river one of 140, with many ways or a sea sometimes more. What only a ground, a
  style or a look proposes is left out there.
- **One level for all of it**, 1.1 m below the square. The hills give way to it: a river never climbs. No plot, tree, garden, field or lamp is in it or on its bank.
- **Bridges** are as wide as the way and a little arched, and the way goes on at both ends without a step. All of a place are of wood, or all of stone, by the seed; on a beach of wood.
- **Boats** lie at a jetty, at a lake and on the beach: `outside: { boats: false }` for none. Jetties and boats go with `outside: none`, bridges stay.
- **Things like any other**: `mill-lane-bridge`, `mill-lane-jetty` and `rowboat-1` take [changes](#changes-by-hand), and are the [standard pieces](props.md#standard-pieces) `bridge`, `jetty` and
  `rowboat`, for which a look can name others in `kinds`. Only a bridge can't be taken away: a way needs it.

**As data** it is `grown.water`, which isn't there in a dry place:

```ts
{
  bed: 'sand:#cdb387', // what lies under it and at its edge
  waters: [
    { id: 'sea', kind: 'sea', side: 'south', level: -1.1, surface: 'water:#3a93a6', outline: [[east, north], …] },
    { id: 'river', kind: 'river', name: 'Mill Brook', level: -1.1, surface: '…', outline: […], line: […], wide: [8.4, …] },
    { id: 'lake', kind: 'lake', level: -1.1, surface: '…', outline: […] }, // on snow with `frozen: true`
  ],
  bridges: [{ id: 'mill-lane-bridge', way: 'mill-lane', water: 'river', at, rotation, half, height, rise }],
  jetties: [{ id: 'church-way-jetty', way: 'church-way', water: 'sea', at, rotation, half, height, rise: 0 }],
}
```

- `outline` goes around the surface counter-clockwise, with what lies beyond the edge. `line` is the middle of a river the way it flows, `wide` its width at each of these points.
- A bridge or a jetty is a box, `half` as long and as wide as it is, that goes from west to east at rotation 0. One walks on it at `height`, in the middle of an arch `rise` higher.
- **`depthAt(grown, [east, north])`** is how deep the water is there, 0 on land. `heightAt` is the bed. `standAt` stands on bridges, jetties and ice, else on the bed.
- `outline` is the shore on the plan, to some 10 cm; exactly where the water ends is where `depthAt` is 0.

**Waves of one's own.** What is built has one mesh for each water, still and level, with the name of its id and `userData: { id, kind: 'water' }`. It is a little clear at its edge
(the points have a color with an alpha; `fading(surface)` makes the material), and the bed below it is part of the ground. A host with waves hides that mesh
(`group.getObjectByName('sea')`) and lays its own surface there, by the `outline` at `level`; small waves need no hole in the ground, for the bed falls away from the shore. A
boat that rides them is built by itself: `buildScenery(grown, materials, { apart: ['rowboat-1'] }).apart.get('rowboat-1')` is a group with its place and its turn, whose origin is 16 cm below the water.

## Around the houses

A village has a fountain or a well with benches, stalls, lamps, signposts, trees along a way, gardens with a path to the door, and fields,
without a word about it. `outside` says it otherwise, one by one, or `outside: none` for none of it:

```yaml
outside: { square: well, stalls: 3, lamps: false, avenue: palm, gardens: wall }
```

| Field | What it says | Without it |
| --- | --- | --- |
| `square` | `fountain` or `well`, with benches around it; `none` for neither | on a meadow and a beach one of them, else a well |
| `stalls` | market stalls on the square, 0 to 5 | by the seed: up to 2, in a desert 2 or 3 |
| `lamps` | street lamps around the square and along the ways, as far as there are houses | `true` |
| `signposts` | one with its name where each way leaves the square | `true` |
| `avenue` | trees on both sides of the ways, a [species](#climates) or `round`, `fir`, `pine`, `palm`, `bare`, `snowfir`, `none` | along one way, by the seed and climate. Without a climate, palms on a beach and in a desert, bare trees in snow, else round ones |
| `gardens` | what is around the houses: `hedge`, `fence`, `wall`, `mixed` for some of each, `open` for only a path to the door, `none` | `mixed` on a meadow, a wall of dry stone on a heath, a fence on a beach and in snow, `open` in a desert |
| `fields` | strips in a few colors with hedges between them, beyond the houses | on a meadow |
| `boats` | rowing boats at jetties, on the beach and at a lake, where there is [water](#water) | `true` |
| `signals` | in a city: traffic lights where its ways cross, one for each direction | `true` in a city |
| `cars` | in a city: how many, 0 to 200, as far as there is room; most are parked, the others on their way, and a fifth of them [beyond the last ways](#the-edge-of-a-city) | 115 in a city, 90 without outskirts |
| `pavements` | in a city: hydrants, mailboxes, bus stops and newsstands along the ways | `true` in a city |

- **Who says it**, the strongest first: the file; the `values` of the scenery's look under the same names; the ground, with the seed. A value of
  a look that doesn't fit counts as none.
- **Nothing else moves with it**: ways, plots and houses are what they are without it. Only a tree that would stand in a path, a
  garden's border, a field or a thing is gone. Trees of an avenue come on top of `trees`, and have the id of their `way`.
- **What has no room isn't there**: nothing stands in a way, a house, a door or another thing. So there may be fewer stalls than asked for, a gap in
  a row of lamps, or no border at a house with a fence of its own. A garden ends at the border of its neighbour. A plot
  with `none` stays free, without a path and a garden.
- **The things are pieces**, the [standard ones](props.md#standard-pieces) `fountain`, `well`, `bench`, `stall`, `streetlamp`, `signpost`, at the water `bridge`, `jetty` and `rowboat`, and in a city `trafficlight`, `car`, `hydrant`, `mailbox`, `busstop` and `newsstand`. So they hear the
  look, and one of its own takes the place of any of them: `look: { kinds: { streetlamp: toadstool.prop.ts } }`.
  A signpost gets the name of its way on the parts `name 1` and `name 1 behind`, where they have a `text`.
- **As data** they are `grown.outside`: `things` with their `id`, `at`, `rotation`, `half`, `height` and which of the `pieces` they are; `gardens` by the ids of their plots with
  `path`, `border`, `gate` and `bed`; `fields`. A place kept from an earlier release has no `outside`, and is built without.
- **Those along a way of a city** are called by it and a number: `5th-avenue-trafficlight-1`, `5th-avenue-car-3`, `5th-avenue-busstop-1`. `describeScenery` says how many of each there are along each way. A car has the number of its place, so some
  are left out, and with more or fewer `cars` the ones that stay are the same.
- **Lamps give no light.** Each has the point where it would be, as `light: [east, north, up]`: a host puts a light there in the evening, best only at the few
  that are nearest, or a halo, which costs nothing.

## Changes by hand

```yaml
changes:
  square-2: none
  mill-lane-l3: { seed: 2, options: { walls: yellow }, name: Bakery }
  mill-lane-l4: { from: timber, look: rustic.look.json }
  mill-lane-r1: { garden: wall, changes: { front-door: { surface: '#b3261e' }, ground-back-3: none } }
  bench-2: none
  5th-avenue-car-3: { options: { kind: truck, paint: '#7d2a2a' } }
  fountain: { options: { bowls: 2 } }
  mill-lane-lamp-1: { from: toadstool.prop.ts }
```

| Field | |
| --- | --- |
| `seed` | another house of the same style |
| `options` | those that are different, one by one |
| `from` | another style for this house. The plot stays as large as the scenery's own style wants it, so its house has to fit there |
| `look` | laid over that of the scenery |
| `name` | what the house is called |
| `use` | what it is for: `cafe`, or `[bakery, home, cafe]` for a row of houses; `home`: nothing else. [Shops and cafés](#shops-and-cafes) |
| `wishes` | how many bedrooms and baths, where the kitchen lies: [for the inside](house.md#wishes-for-the-rooms) |
| `garden` | what is around this house, a word of [`gardens`](#around-the-houses) |
| `changes` | by the id of something in the house, also [inside](#inside-the-houses): `none`, or its fields that are different, `null` for one that goes. For a piece from a file they are as [in a house](props.md#changes-by-hand) |
| `house` | a `House` that stands there as it is, made by hand or frozen, with its front in the south where the plot begins |

No other house and no plot changes with that. A change that can't be done is a warning in `problems`, and the house is there without it: a
wrong option, a style that doesn't exist, a thing that is gone, a wall after which the house would be broken, a
piece that can't be made that way or has no room on the plot.

**A thing outside** has an id as well: `fountain`, `well`, `bench-1`, `stall-1`, `square-lamp-1`, `mill-lane-lamp-1`, `mill-lane-signpost`, `mill-lane-bridge`, `rowboat-1`, `field-1`. It
takes `none`, or `from` (another piece), `options`, `seed`, `look` and `changes` by the names of its parts; a field takes only `none`. The others keep their
ids and places. `describeScenery` has the ids there are, and one that is nowhere is a warning.

**`freezeScenery(scenery, grown, ids?)`** puts the houses that have grown into `changes`, all or some. The same place grows from it, whatever becomes of the
style; ways, hills and trees still follow from the file. (`inPlot` says there that a house lies in its plot by its own coordinates.) Such a file is
large: some 15 kB a house with `fachwerk`, more with others, and up to 320 kB with [its inside](#inside-the-houses). A plain house that stands in for a broken one isn't frozen.

## Shops and cafes

`uses` says what there is besides homes, and how often each beside the others; `mixed` is as usual:

```yaml
style: brownstone
city: { avenues: 3, streets: 4 }
uses: { cafe: 3, bakery: 2, bookshop: 2 }
changes: { block-1-3-s1: { use: [bakery, bookshop, cafe] } }
```

There are `cafe`, `tavern`, `bakery`, `grocery`, `bookshop`, `florist`, `records`, `hardware`, `lamps`, `barber`, `laundry`, `pharmacy`, `tailor`, `gallery` and `workshop`. They are at the square, at corners and on the ways near the middle; further out are homes. Each goes by
its plot alone, so one that is changed leaves the others as they are, and none is on a plot that is too small for it.

- **The style makes the front**, if it [hears the use](#styles-that-hear-the-use). A `use` in `changes` for another style gives a warning.
- **`growInsides` makes the rooms**: the café at the street, its kitchen behind it, and where all houses of a row are shops, a door beside them that leads up to the flats. `cafe.counter` is a thing in it, to change like any other.
- **Without `uses` nobody says anything**: the houses are what they were, some with a word over the door and a home behind it.

| Style | At the street |
| --- | --- |
| `timber`, `crooked` | A shutter folds down as a counter. The sign hangs from an iron arm and a barrel stands at the tavern. |
| `machiya` | Lattice, split curtain and a sign under a paper lantern. The use takes precedence over `houses`, including `home`. |
| `harbour` | A merchant's house with a striped shade and a stoop to the flats. Two can stand side by side where both fit. |
| `coast` | A striped awning below the balconies, with a table outside a café or tavern. |
| `chalet` | A shop with its trade painted on the balcony, a door to the yard and a separate entrance to the rooms upstairs. A tavern gets two balconies. |
| `island` | One trade between two arched windows. The goods stand under a striped blind, café and tavern tables under cane. |
| `frontier` | One painted sign above the boardwalk, swinging half doors at the saloon and a separate entrance to rooms above a shop. |
| `boathouse` | A tall store with a sign over the deck, a door to the yard and a separate one to the rooms above. |
| `adobe`, `log` | One storey for the trade, behind three arches in clay or a boardwalk with a painted false front. |
| `downtown`, `warehouse` | Up to three trades behind plate glass or steel bars. The first `home` is the lobby, otherwise it stands at the right. |
| `suburb` | A shop with a separate door to the flat above, or a one-storey row of up to three shops. Tables under striped awnings at cafés, bakeries and taverns. See [garden-suburb](../examples/garden-suburb.scenery.yaml). |
| `toadstool` | One round room, a serving hatch and a sign on a twig. A tavern has a wider stem. A trade takes precedence over `houses` and `storeys`. |
| `brownstone` | Up to three houses in a row, with the stairs beside the shops. |

A single front takes the first word. A narrow `machiya` or `harbour` shop stays one storey high if the stairs would take space the trade needs.
The city styles honour `signs: false`.

[Main Street](../examples/frontier.scenery.yaml) uses `frontage: row` to join the boardwalks. A plot with `use: home` gets a plain board house.
In the [ghost town](../examples/ghost-town.scenery.yaml), `uses` is absent. Old signs remain near the square and the doors still open.

[examples/shops](../examples/shops.scenery.yaml) is a square with shops around it. How it goes from the place down to the rooms: [levels.md](levels.md).

## Inside the houses

What grows are houses as one sees them from the street: a hall on each storey, no stairs. **`growInsides` gives whole houses to go into**, for the
plots one names. Nothing in the file asks for it.

```ts
const { grown } = await growScenery(scenery, { read })
const { grown: open, problems, style } = await growInsides(scenery, grown, { ids: ['square-3'], read })
buildScenery(open, materials, { apart: ['square-3'] })
```

It is the same place, with inner walls, doors, stairs and furniture in these houses, as plain data; `ids` left out means all of them. It takes 1 to 4 s
for a house of three storeys (with other work on the machine) and adds 60 to 320 kB to its data, so it is for the houses a camera or a person goes to.

- **Outside it is the same house**: outer walls, windows, doors, roofs, garden and place stay as they are.
- **One way for all styles** (`src/scenery/insides`). The stairs go up in one place through all storeys. Around them is a hall, and around that are the
  rooms, each with a door; no wall ends at a window, no stairs stand before a door. Every room is reached from the front door. Under a low roof the attic is reached and stays one empty room.
- **What a room is for** is up to the household: [below](#what-a-home-has). The ids say it: `living`, `kitchen`, `dining`, `bedroom`, `children`, `guestroom`, `study`, `sitting`, `library`, `workshop`, `bath`, `toilet`, `dressing`,
  `pantry`, `utility`, `storeroom`, and `hall` and `landing`, which stay empty. A second one is `bedroom-2`. [Standard rooms](rooms.md#standard-rooms) furnish them, or those a look names in `kinds`.
- **Wishes** of a plot say what its rooms are to be, `square-3: { wishes: { bedrooms: 3, kitchen: back } }`: [the same as for a house by itself](house.md#wishes-for-the-rooms).
- **The look** is that of the scenery and of the plot, as for the outside: with `look: gnome.look.json` there are toadstools to sit on.
- **The dice** are those of the plot: the same file gives the same household, another `seed` another one.
- **Changes** go where all others are, `living.sofa` for a thing in a room, `kitchen-door`, `stairs` or `living` for the rest:

  ```yaml
  changes:
    square-3: { changes: { living.sofa: { options: { width: 2.4 } }, kitchen.plant: none, study: { from: bedroom, name: Guests } } }
  ```

  Ids stay as long as the house and the seed do. `growScenery` tells what is nowhere in the house; what is wrong with a thing in a room only `growInsides` can say,
  with the id of the plot as all others. Other options for a room may furnish it anew.
- **`freezeScenery` with this `grown`** keeps the insides, and `growInsides` leaves such a house alone. A house frozen without one gets it from its own seed, else that of the scenery, and the look of that.
- **A style that has an inside of its own keeps it**: a house with stairs, inner doors or things on its floors is not divided, nor one with a room
  that says what furnishes it (`from: 'living'`). Those rooms are furnished. So does one [without walls](#houses-without-walls), such as a tent.

### What a home has

Every home has a living room, a kitchen, a bedroom and, from about 35 m² on, a bath. The rest is up to its size, its storeys and the seed:

- **The table** stands in a large kitchen, in a dining room between kitchen and living room, or beside the sofa. These rooms are open to each other where a wall is long enough.
- **Upstairs** are the bedrooms and a bath, in larger homes a second one with a door from the bedroom only, a dressing room, a library or a second living room. Guests sleep up there or on the ground floor.
- **Beside the kitchen** may be a pantry, by the front door a toilet for guests, a study or a utility room, and a storeroom where a corner is left. A small house may have its stairs in the living room.
- **One storey** has a short hall, or one comes in through the living room or a large kitchen.
- **Tall, large houses are flats**, one or several around each landing, each with a kitchen and a bath of its own. Wish for `bedrooms`, `baths` or `rooms`, and it is one home. A house is furnished from the ground up as far as some 20 rooms go;
  the flats above are empty until a [change](#changes-by-hand) says what furnishes a room: `living-5: { from: living }`.

[`wishes`](house.md#wishes-for-the-rooms) decide before the dice. To compare what a style gives, `bun scripts/plans.ts adobe --draw out/adobe.svg` puts the plans of many seeds on one sheet, and tells how many are different. `bun scripts/sweep.ts adobe` counts homes nobody would move into: a room behind the flat or the bedroom of others, no bath, no kitchen.

#### How it is planned

1. **What the household wants** (`insides/household.ts`): rooms for each storey by the table of [kinds](../src/scenery/homes/kinds.ts), which has their sizes, ways in, neighbours and how often a home has one.
2. **Where stairs and halls can go** (`insides/frames.ts`): all places in steps of 1.2 m, and around each a handful of ways to divide a storey into blocks beside the hall. Where it can be, the front door leads right to the stairs; in a small house a kitchen, a bath and a place to live and to sleep come first.
3. **Which room goes where** (`insides/fill.ts`): each block is cut into up to four rooms, every cut tried for all rooms that are wanted, and the best are taken that go together. No room is behind a bedroom or a bath, but for a second bath, a dressing room, a study or a cupboard.
4. **Which plan it is**: the [judge](../src/scenery/homes/judge.ts) says what is wrong with each room, from too small to no window. Among plans that are nearly as good the seed decides, and up to three households are tried.

What it can't do: a tower or a dormer above the last storey as large as the house gets no stairs and stays empty; a wing behind a wall is one room. Rooms with slanting walls aren't
divided. Stairs may cover part of a window where there is no better place. A house of three rooms or fewer may have no bath. Halls have no furniture yet.

## A style as a program

The place stays a file; what its houses look like may be a program. `style` is then the name by which the host finds its text:

```yaml
style: coast.style.ts
```

```ts
import type { House } from 'formhouse'
import type { Dice, StylePlot } from 'formhouse/scenery'

export const room = { wide: [11, 16], deep: 18 }

export default function house(plot: StylePlot, dice: Dice): House {
  // one house for this plot
}
```

It is called once for each plot that gets a house. Types may be in it, they are only left out.

**`room`** says how large the plots are, in metres: `wide` from 6 to 24, `deep` from 6 to 30. Without it they are as above. Around the
square each is as wide as the narrowest, or 10.6 m if the range has that in it, and the square is as large as ten of them need.
Beside a way there is a gap of 1.8 m at least between two plots, and a front is 0.6 to 2.4 m from the edge of the way.
In a [city](#a-city) there is none: houses that are to touch have to be as wide as their plot, and `free` is 0 on that side. A house at a corner has `street` on one side as well as in front.

In a [street network](layouts.md) a style can ask for narrower plots along a row of houses with `room.row`, a pair of widths like `wide`.

**`ground`**, if the style exports it, is the kind of ground it goes with: `export const ground = 'beach'`. The scenery and its look [may say
another one](#the-ground). A house doesn't hear which it is.

**`water`** is the same for [water](#water), as in a file: `export const water = 'sea'`, or `{ river: true }`.

**`outside`** says [what is around the houses](#around-the-houses), in the same words: `export const outside = { gardens: 'open', lamps: false }`, or `'none'`. What it
leaves out suits the ground; the scenery and its look may say something else for each of them.

**`plot`** is all a house hears. It never knows another house, so none changes another.

| Field | |
| --- | --- |
| `id`, `at`, `number` | `mill-lane-l3`, `way`, 3; `square-1`, `square`, 1; in a city `block-2-1-s3`, `way`, 3 |
| `wide`, `deep` | the room there is |
| `edges` | what lies `front`, `right`, `back` and `left`, seen from the street: `street`, `square`, `neighbour` (the next plot is less than 8 m away), `water` (within 40 m, and no plot before it; never in front) or `open` |
| `free` | metres to the next plot `left`, `right` and `back`, up to 20 |
| `slope` | how much higher the hill is than the plot, 5 m beyond each side; less than 0 where it falls away. The plot is level |
| `central` | how near it is to the middle of the place: 1 at the square, 0 at the edge, two decimals. So a style can have towers in the middle and low houses outside |

**A house lies in its plot**: x runs from 0 to `plot.wide`, y from 0 at the front to `plot.deep`. Front yards and set-back wings are
up to the program. Walls, rooms, roofs with their overhang, zones and objects have to be inside; half a metre more is let through, and
the crown of a tree may hang over the edge for a metre.

**`meta`** says [what the style is](programs.md#what-a-file-says-about-itself), for whoever looks for one: a line, its roles (`townhouse`, `warehouse`) and tags (`harbour`, `brick`).

**The third argument** is what is set: [the options](#options-of-a-style), if the style has any.

`alone: true` is there only when [somebody wants this house by itself](house.md), not on a plot of a village. `suburb` gives one half of two there, and both halves on a plot.

#### Styles that hear the wishes

`export const hears = ['wishes']`, and the fourth argument is [what somebody wishes for the rooms](house.md#wishes-for-the-rooms): always an object, `{}` without wishes. Such a style can plan the house
from them, and **it is responsible for them**: it brings [an inside of its own](#inside-the-houses), nobody counts the rooms again, and `inside: false` keeps them. A style
without that line gets nothing new, and its wishes are for the step that makes the insides.

**What can't be is refused**, not swapped for something else without a word. In the place of a house the program returns a sentence and the field it is about:

```ts
return { refuse: 'a bungalow has one storey: leave out storeys', at: 'options.storeys' } // or 'wishes.bedrooms', 'plot.wide'
```

That is no fault of the style, so `style` stays empty. `growHouse` gives no house and one error at that field of the file, `options: a bungalow has one storey: leave out storeys`; when the file says nothing
there, at `options`, `wishes` or `plot`, or at the file. In a scenery a plain house stands there, with a warning at the field that says it: in the `changes` of its plot, its block or its way, or in the scenery's own `options`,
once with all plots it is about. Any style may do this, for its options as well. Say what would do, with numbers: a person reads it, or an agent that writes the file again.

#### Styles that hear the use

With `export const hears = ['use']` a plot has `use` as soon as the scenery or its `changes` say something about it: a list such as `['bakery', 'home', 'cafe']`, along the street from the left, and an empty one
where there are only homes. A style takes as many as it has fronts. It makes the front and the sign, and one room behind each on the ground floor, with walls between them and a door of its own to the street:

```ts
rooms: [{ id: 'shop-0', name: 'Shop', outline, floor: 'planks', walls: 'plaster', use: 'bakery' }]
```

What is in that room follows from the word: the style furnishes nothing. Those who live above need a way up that is not through the shop: a room from 2.35 to 3.4 m wide between the middles of its walls, with a door to the street, becomes a hall with the stairs, and the homes begin one storey up.

#### Houses without walls

A tent is a house of one storey with one room: `floors` has no `walls` at all, `rooms` has the room with the outline of the cloth, which may
be round, and `objects` the tent, made of `parts`. Several tents on one plot are one storey with several rooms. The rooms then say where the house is, for the trees, gardens and lamps around it; ropes, flags
and what else stands on the plot don't count. With no roof there is no ceiling either. Cloth that hangs straight down may as well be walls: thin ones
with `surface: 'fabric:…'` and a `passage`. A path from the way to the door needs a door in an outer wall.

**`dice`** has no stream of random numbers: every number belongs to a name. The same name on the same plot is always the same, so a
new decision changes none of the others, and each needs a name of its own (`window-0-3`, not `window` in a loop).

```ts
dice.between('depth', 7, 11)
dice.whole('storeys', 2, 4) // both included
dice.pick('plaster', ['#f6f2ea', '#ebd0a2'])
dice.chance('balcony', 0.3)
```

A `seed` in `changes` throws them all again for that plot.

**Pieces from files** may be named in the house (`from`, `options`, `seed`, as in [any house](props.md#in-a-house)), if the host hands `growScenery` a `read` for them. The
grown house has their parts in it. One that can't be made is left out, with the reason in `style`.

**It runs as foreign code**: in a sandbox without network, files, clock or `Math.random`, with nothing but the plot, the dice and the options, and
each plot anew. It has 60 s for all houses of a place (`timeout`; what stands around them has a third of that on top), 10 s for one house and 300 kB for its data; its text is at most 150,000
letters with 20 exports. A house holds up to 1500 walls, openings and parts, where a whole piece of the catalog (a tree, a bench)
counts as 30; what stands inside, on a `floor`, isn't in that. Some 250 openings and parts are fine; more get slow to draw.

The same place comes from it in every engine: the last digits of `Math.sin`, `Math.pow` and the like, in which engines differ, are cut
off, and `localeCompare` goes by letters alone. Only `**` with a broken exponent is as the engine has it: write `Math.pow`. `import` is
for types.

**What is wrong with a house** makes it a plain one, and the place is there all the same: the program throws or doesn't end, the house
has errors (`checkHouse`) or neither outer walls nor [a room without any](#houses-without-walls), holds too much, or is larger than its plot. The same reason on many plots is told once:

```
mill-lane-l3, church-way-r1, square-4 and 9 more got a plain house: line 41: TypeError: Cannot read properties of undefined (reading 'at').
square-7 got a plain house: roof "wing" with its overhang reaches 0.9 m beyond the left of its plot: x is from 0 to plot.wide, …
```

What is wrong in a finished house has no line: nobody can say where in the program it comes from. How things stand in a house (a bush
before the door) isn't looked at, for that takes longer than all the rest. A program that can't be read, throws before any house is
made or takes too long is an error of the whole place.

```ts
const { grown, problems, style } = await growScenery(scenery, { styleOf: (name) => textOf(name), read })
```

`read` gives what is in the files of looks and pieces. `grown` is the place, `problems` is about the scenery as from `checkScenery`, `style` about the program, for `styleLines` to put into
words. `checkScenery(scenery, { styles: ['coast.style.ts'] })` takes these names for known; how many houses there is room for only
`growScenery` can say, for it depends on `room`.

**These styles come along as texts** to use, read and change:

- `suburb`: homes as most people have them, detached, in pairs, in rows or as bungalows, [planned from the wishes](house.md#a-home-to-begin-with);
- `timber`: half-timbered houses with jettied floors;
- `machiya`: Japanese town houses, shops, inns and storehouses;
- `coast`: plastered houses in steps, with terraces;
- `island`: whitewashed houses of the Cyclades with blue shutters, barrel vaults and outside stairs up to terraces;
- `harbour`: tall brick fronts with gables and hoists;
- `adobe`: a town of clay in the desert, with flat roofs one lives on, stairs outside, domes, sails for shade and wind towers;
- `frontier`: a gold rush town of the American West with false fronts and porches on posts, on desert ground;
- [`chalet`](#alpine-villages): Alpine farmhouses and guest houses with low gables, shutters and flower boxes on carved balconies;
- `boathouse`: a fishing village as in Norway, of red boards and white trim: cabins on decks, boat houses with a gate and a boat before it, tall stores with a hoist, and racks with fish that dries;
- `log`: a village of the north, of round logs under turf, boards or shingles, with porches, galleries and storehouses on posts;
- `crooked`: a town out of a fairy tale, where tall houses lean under bent roofs, with turrets and round windows;
- `toadstool`: a village of gnomes, who live in toadstools, pumpkins, tree stumps and acorns;
- `downtown`: the middle of a big city, with towers of glass, stepped ones of stone under a crown, plain blocks of offices and flats, and older houses with a cornice, all over shops and lobbies;
- `brownstone`: rows of town houses with steps up to their doors, bay windows and heavy cornices, and tenements with fire escapes over shops;
- `warehouse`: brick lofts with large windows of many panes, depots with loading docks, low factories with saw-tooth roofs, and water tanks on top;
- `tents`: a camp of pavilions, yurts and tipis;
- `festival`: a stage, a big top, food trucks and a wheel around the square, camps with small tents and vans along the ways;
- [landmarks](#landmarks): `chapel`, `lighthouse`, `windmill`, `castle`, `station`, `greenhouse`, `pagoda`, `domechurch` and `playground`.

`adobe` proposes the ground `desert` with a lake and `log` `snow`; both also stand on another `kind`. `STYLES` has all names, `await styleText('coast')` the text of one, to show, copy and change.
They are in `styles/`; `bun scripts/styles.ts` makes modules of them, which are only loaded when somebody asks for one.

Formhouse runs styles with `generatorOf(text, limits)` from madmanscript. Hosts can use the same function for
[files of their own](programs.md#kinds-of-your-own).

## Options of a style

A style can have dials of its own, so that one serves many villages. It exports what can be set, and gets it as the third argument,
always all of it, with the defaults where the scenery says nothing:

```ts
import type { Dice, OptionsOf, StylePlot } from 'formhouse/scenery'

export const options = {
  floors: { type: 'integer', minimum: 1, maximum: 4, default: 2, description: 'Storeys of a house' },
  walls: { type: 'string', enum: ['brick', 'plaster'], default: 'brick', description: 'What the walls are made of' },
} as const

export default function house(plot: StylePlot, dice: Dice, { floors, walls }: OptionsOf<typeof options>) {
  // …
}
```

```yaml
style: boxes.style.ts
options: { floors: 3 } # only what is to differ
```

They are a small part of JSON Schema, from which a slider, a list, a color field or a switch can always be made, and a message that
says what to write instead:

| `type` | Needs | May have |
| --- | --- | --- |
| `number`, `integer` | `minimum` and `maximum` | `multipleOf`: both ends are multiples too, so it is the step of a slider |
| `string` | `enum`, 2 to 24 texts, or `format: 'color'` for `#rrggbb` | |
| `string` | one of some texts or a color: `anyOf: [{ enum: ['mixed', 'white'] }, { format: 'color' }]`, in this order | |
| `boolean` | | |

Each has a `default`, and may have a `title` and a `description` of up to 200 letters. `look: 'wood'` is the name in a
[look](programs.md#looks) that it takes, where its own is another. There are 12 at most, with names like `floors` or
`roofColor`. Anything else is an error of the style, with its line. `room` is the same whatever is set, so the plots stay where they
are.

**What a scenery sets wrong** is an error at that field, and there is no village:

```
options: the style "coast" has no option "pitch": leave it out. It has walls, roofs, shutters, pergolas
options: storeys must be "mixed", "one" or "two" in the style "fachwerk", got "three"; without it, it is "mixed"
```

`checkScenery` knows the options of the styles that come along. Of others only `growScenery` can say this, for their text has to be
read; until then it is only looked at whether each is a number, a text, true or false.

```ts
const { schema, problems } = await styleOptions('coast') // or the text of a style
// { type: 'object', properties: { walls: { type: 'string', enum: […], default: 'mixed', … }, … }, additionalProperties: false }
```

`lookOptions(schema, look)` gives what a look sets there, `{ beams: '#7a2f24', walls: ['#f2c230', '#3fa7c4'] }`: what a control shows
where the scenery says nothing, instead of the default. A list is rolled for each house; where some of it doesn't fit, the default may come, too. `look` is one, or the text of its file.

`styleOptions` grows nothing. For a name that comes along it is there at once; a text is read, which takes a moment for a long one: keep the
result as long as the text is the same.

[The post town](../examples/post-town.scenery.yaml) uses `machiya` and the [Japanese set](props.md#japanese-rooms).
Read its files from `examples/`. Try `growInsides` with `ids: ['kiso-road-r23']` for the inn on Kiso Road.
The file sets the autumn leaves. Time of day belongs to the viewer. In Formshot try `{ view: 'kiso-road:222', time: 'evening' }`.

The styles that come along:

| Style | Options |
| --- | --- |
| `fachwerk` | `storeys`, `pitch` of the roofs, `walls`, `beams`, `roof`, `accent`: shutters and doors |
| `suburb` | `kind`: detached, semi, terraced or bungalow, `area` in square metres and `storeys`, 0 for what suits, `roofs`, `garage`: garage, carport or none, `solar`, `walls`, `roof`, `wood`: carports, canopies, terraces, `accent`: doors |
| `timber` | `storeys`, `pitch`, `walls`, `framing`: plain or rich, `wood`, `roof`, `accent` |
| `machiya` | `houses` (home, shop, inn, storehouse or farm), `storeys` (one or two), `detail` (plain or rich), `walls` for plaster, `roof` for tiles or thatch, `wood` for lattices and boards, `accent` for shop curtains |
| `coast` | `walls`, `roofs`: tiled or flat, `shutters`, `pergolas`, `tiles`: the color of the roofs, `wood` of pergolas, tables and chairs |
| `tents` | `houses`: pavilions, yurts, marquees, ridges or tipis, `walls` and `roof`: the cloth, `wood`, `accent`, `flags`, `camp`: fires, crates and small tents |
| `festival` | `houses`: camps, or one thing such as `stage`, `bigtop` or `bar`, `colors`: sunset, candy, forest or neon, `walls`: the cloth of the tents, `roof`: gazebos, awnings, stage, `wood`, `accent`, `strings`: flags and lights, `lively` |
| `playground` | `kind` (auto, playground, court, football, basketball or carousel), `era` (modern, classic or rustic), `walls` for fences and posts, `roof` for canopy stripes, `wood`, `accent` |
| `harbour` | `storeys`, `gables`, `walls`, `frames`: the color of the windows, `roof`, `accent` |
| `downtown` | `houses`: glass, deco, office, flats or cornice, `storeys`: in the middle of the place, 4 to 16, `walls`: stone, brick or a color, `glass`: its tint, `roof`: also the crowns, `wood`: water tanks, `accent`: awnings, shop signs and doors, `signs`, `tanks` |
| `brownstone` | `houses`: flat fronts, bays or tenements, `storeys`: three to five, `walls`: brown, brick, painted or a color, `wood`: cornices and frames, `roof`, `accent`: doors, awnings and shop signs, `stoops`, `escapes`, `signs` |
| `warehouse` | `houses`: lofts, depots or factories, `storeys`: 2 to 7, `walls`: red, yellow, painted or a color, `roof`: also the sheet metal over the docks, `wood`: water tanks and crates, `accent`: roller doors, window bars and shop fronts, `signs`, `tanks`, `escapes` |
| `adobe` | `houses`: steps, courts, domes or towers, `domes`, `sails`, `walls`, `roof`: domes and tops of towers, `wood`: beam ends, ladders and poles, `accent`: doors and sails |
| `island` | `paint` on doors, shutters and rails, `flowers` (none, scattered or lush), `roofs` (flat, mixed or vaulted), `walls`, `roof`, `wood` |
| `frontier` | `condition`: kept, weathered or abandoned, `walls`: boards, `wood`: posts and boardwalk, `roof`: shingles, `accent`: doors and signs |
| `chalet` | `age` of the timber, `flowers` on balconies, `walls` of plaster, `roof` shingles, `wood` before the sun darkens it, `accent` on doors |
| `chapel` | `walls` of the nave and tower, `roof` tiles, `metal` of the dome, `wood` for the pews, `accent` on the door and clock |
| `log` | `houses`: cabins, longhouses or lofts, `stores`: on posts in the yard, `carving`, `walls`: the logs, `roof`: turf, boards, shingles or a color, `wood`: what is carved, `accent`: doors and frames |
| `boathouse` | `houses`: cabins, boathouses or stores, `walls`: red, yellow, white or a color, `fish`: racks behind the houses, `roof`: slates, `wood`: posts, decks and racks, `accent`: doors and gates |
| `crooked` | `houses`: gables, hats or turrets, `storeys`, `bend`: how crooked, 0 to 10, `walls`, `roof`, `wood`, `accent`: doors and shutters |
| `toadstool` | `houses`: toadstools, pumpkins, stumps or acorns, `storeys`, `dots`, `walls`: the stems, `roof`: the caps, `wood`, `accent`: doors and flowers |
| `domechurch` | `bells` (1 to 3), `walls`, `roof` for the dome, `wood` for pews and bell yokes, `paint` for doors and windows |
| `lighthouse` | `storeys` below the lantern, `mark` (bands, belt or plain), `shape` (round or square), `walls`, `roof` including the daymark, `metal`, `wood`, `accent` |
| `windmill` | `kind` (tower, smock, post or island), `sail` (set, reefed or bare), `wood`, `walls`, `roof`, `accent` |
| `castle` | `keep` (square or round), `storeys`, `crowns` (battlements, spires or mixed), `walls`, `roof`, `wood`, `accent` |
| `station` | `hall` (barrel or gable), `canopy` (glass or slate), `walls`, `roof`, `metal`, `wood`, `accent` |
| `greenhouse` | `kind` (auto, garden or palm), `metal`, `roof` for the tint of the glass, `walls`, `wood`, `accent` |
| `pagoda` | `tiers` (three or five), `eaves` (low or swept), `walls`, `paint` on posts and brackets, `roof`, `wood`, `accent` |

In the [island village](../examples/island.scenery.yaml) the high room stands uphill, leaving a terrace on the low side.
The [little harbour](../examples/island-harbour.scenery.yaml) uses a canal open to the sea, with a way along either bank.
Both `island` and `domechurch` take `accent` of a look as `paint`.

**Machiya** fill the width of the plot. In a city and along the streets of an old town the gables meet. A village leaves space between houses,
and out along its ways there is room for steep thatch. A corner has windows along the side street. A garden by the river leaves that side open.
Shops and inns have a cloth in the doorway and paper lanterns. Inside they get the same rooms as any home unless a plot asks for others.

**All of them take the same four names of a look**, as a color or, where they have them, words: `walls`, `roof`, `wood` and `accent`. For `wood`
that is `beams` in `fachwerk` and `frames` in `harbour`; in `coast` `accent` is `shutters` and `roof` is `tiles`. So one look makes
any of them bright, and the houses keep their shapes. A color is on the material that is there: plaster, bricks,
tiles, the grain of wood. Stone stays as it is. Boards usually take `wood`. The logs in `log` and siding in `frontier` take `walls`.

`mixed` is what a style does by itself. **An option for a new thing keeps the old houses**: a die thrown before is thrown under the same name,
and the default takes the old way.

### Alpine villages

The same square in [summer](../examples/alpine.scenery.yaml) and [snow](../examples/alpine-snow.scenery.yaml). Follow Market Steps up from Mill Lane to the spring between the bakery and the guest house. The `chapel` stands on the `hilltop` site. It needs 9 × 10 m and also fits on the green or at the head of a street.

A `chalet` has its gable towards the street. Near the square some have a second balcony. Further out the roof often runs on over a barn, or a little hay barn stands on stones behind the house.
Set `age` to `fresh`, `weathered` or `blackened` instead of `mixed`. The ground puts snow on the roofs. Set `flowers: none` for bare balconies in winter, `some` for alternate boxes or `full` for a whole rail in bloom.

### Landmarks

These have the role `landmark` in the stock. Buildings have their own rooms and stairs. Try one [by itself](house.md) with
`{ "from": "castle", "plot": { "wide": 20, "deep": 22 } }`.

Every [layout](layouts.md#the-kinds) keeps a site for one. `landmark` says what stands there. It can be any style, also one of your own:

```yaml
style: harbour
layout: canals
landmark: lighthouse
changes:
  quay: { options: { mark: belt } } # the id of the site: options, seed, look, or a finished house
```

The site is `axis` in the old town, `hilltop` in the hill town, `quay` at the canals and `green` in the garden suburb, with a
number after it if a way has that name. `describeScenery` tells it. Without `landmark` a small park is there, as with `quay: none`.
A landmark comes on top of `houses` and moves no other house. What is said about its way doesn't count for it. A
drawing may have several sites: `landmark` is for the first, `changes` with `from` for each.

In a city, leave a block free for a park. A landmark takes a plot clear of the path in the first park with room. Where none of its plots
is large enough, as for a windmill, it gets a site of its own size there.
Its id is `green`, again with a number if needed.

```yaml
style: brownstone
city: { avenues: 4, streets: 4 }
landmark: playground
changes:
  block-1-1: none
  green: { options: { kind: basketball } }
```

A village finds a site only when it has a `landmark`. Its id is `green`, too, and `changes` are the same.

```yaml
style: harbour
village: { houses: 30 }
water: sea
landmark: lighthouse
```

- A `lighthouse` stands beside the way that comes nearest to the sea, or else to the lake or the river. A `castle` looks for high ground
  near the square, a lighthouse without water, too. A `windmill` stands beyond most houses, and everything else as near to the square as it can.
- The site is 20 × 20 m or, where that comes nearer, 18 × 12 m. A castle takes the small one only if there is no large one.
- The plots it lies on go, their houses stand further out instead, and all others stay. It never takes one at the square.
- What `green` names with `from` has its say about the spot, if it is one of the styles that come along. `freezeScenery` writes that one down as the `landmark`, so that the house stays where it is.
- With `green: none`, or without a `landmark`, the village is what it always was. Where the houses need all the room, the landmark
  is left out and a warning says so: ask for fewer houses.

For a second landmark choose a plot on the map and use
`changes`. Its size stays the same. A refusal says how much space to allow, width first.

```yaml
changes:
  mill-lane-r3: { from: windmill, options: { kind: post }, garden: none }
```

- The [island church](../examples/island.scenery.yaml) needs 12 × 11 m. The third bell stands above the first two.
  The island windmill fits on 8.6 × 11 m. Ten spars carry triangular sails above a low white tower.
  A layout can also have a parish church, gate or watchtower of its own. Leave one out by id with `changes: { church: none }`. Its site stays free.
- A [playground on the green](../examples/playground.scenery.yaml) needs 8 × 8 m. As the plot grows, four things to play on become as many as seven. By itself or on the green, `auto` makes a playground. It puts a [carousel](../examples/carousel.scenery.yaml) on the first plot at the square and sometimes a court on other plots. A court gets two goals or two hoops. Choose `football` or `basketball` to decide which. The style takes no shop or trade from `use`.
- In the [village](../examples/landmarks/village.scenery.yaml) a post mill fits on 14 × 11 m. The taller mills need 18 × 11 m for their sails. At the square stands a palm house. From 11 × 11 m it gets a dome, down to 6 × 7 m a garden glasshouse stands there instead.
- On the [canals](../examples/landmarks/canals.scenery.yaml) the keeper lives in front of the light on 9 × 15 m. On 14 × 9 m the cottage stands beside it.
- The [hill town](../examples/landmarks/hill-town.scenery.yaml) has a keep on the high side of its plot. It needs 9 × 9 m. On 15 × 17 m it has a curtain wall and two towers at the gate, on 20 × 20 m two more at the back.
- In the [old town](../examples/landmarks/old-town.scenery.yaml) a halt faces the market. It needs 9 × 12 m. From 15 m wide it has wings for waiting passengers and parcels. The pagoda in Church Way needs 11 × 11 m for its eaves.

## The style that is built in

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

The dice of a house are the hash of the scenery's seed and its plot's id, or of its own `seed` in `changes`. Ids say where
a plot is: the way, the side seen from the square, the number (`mill-lane-l3`), and `square-1` onwards.

- **More houses**: `houses: 41` is the 40 before and one more, at the end of the order, which runs from the square outwards. A
  tree in its garden may go; another one comes elsewhere.
- **Another `seed` in `changes`** changes that house.
- **A new way** at the end of the list takes its place at the square and the plots it crosses. A renamed one has other houses.
- **Same place in every engine**: `Math.sin` and `Math.hypot` differ in the last digits between them, so lengths are
  rounded to 1 mm before anything is decided by them. A test compares Node and Bun.

## Checks

`checkScenery` finds everything at once, as `Problem`s with their path, like `checkHouse`. Errors say what to write instead:

- `choose one of village, city and layout, for example layout: old-town`
- `city: 6 avenues and 4 streets with houses of "timber" between them need a ground.size of 360: a larger one than 200, or fewer of them`
- `village: houses is 90, but 3 ways have room for 62: fewer houses, another way or a larger ground.size than 340`
- [what is wrong with `options`](#options-of-a-style)

A warning, since another seed moves plots: `changes "church-way-r15": no house gets there, the 40 houses end before it`.

## What is drawn

- **Shells**: outer faces only, windows laid onto the wall, each one face with frame and panes [drawn on it](#windows-in-the-evening). They take every house of one block under one roof of any
  type, also when they stand on a plinth (`elevation` of the first of several storeys); timber made of plain boxes becomes beams, other things outside are built as in a house. A house of another shape (wings,
  several roofs, a flat in a building), or one with skylights, solar panels, lights along its roof, terraces or paths (`zones`), is
  built whole, without its lawn and its inner walls; zones lie as high as its plot, also where the hill goes on beside it. What a house brings as
  `materials` (photos, patterns) isn't shown yet: a library has the pictures of one house.
- **One mesh a surface** as it is written (`plaster:#efe2bf`), and one with vertex colors for everything plain.
- **Light, sky, haze and time are the host's.** Shells know only the day, in summer or, on `snow`, in winter.
- The ground goes on for 280 m beyond the edge of the place, for the haze to end it; a sea three times as far.
- **Water**: one mesh each, and one for the bed.
- **Grass** is a picture on the ground, and around a camera close to it there are blades: one mesh that the graphics card puts there and that a ray doesn't hit. It costs around 1 ms a picture, and nothing from above.
  None grow on ways, the square, pavements, beds and fields, in houses, in the water or in winter. In a village grass also grows over the edges of ways. Without `Materials.blades` and `creeping` the ground is flat, as it was before 0.28.

### Windows in the evening

```ts
import { darkness } from 'formhouse'
import { MaterialLibrary } from 'formhouse/three'

const materials = new MaterialLibrary()
// With each picture, as the sun goes: 0 by day, 1 at night.
materials.darkness = darkness({ month: 6, hour: 21.5 })
```

- **One number for all windows** of all places built with these materials: it changes a value on the graphics card. Nothing is built again, no material changes and no shader is new, so it may go with every picture of a film.
- **Which windows have light** comes from the seed of the place, the plot and the house: the same file has the same ones. Of 100 windows of a storey 12 to 68 have some, in houses of up to four storeys 30 to 75, and 90 of those of shops. They light up one after the other, in slightly different tones, a few of them cold.
- **At 0** all is as if there were none. Until a host sets `darkness`, it goes with the `scene.time` of the house that the library has: 0 by day, 0.6 in the evening, 1 at night; a library without a house has day.
- **They shine by themselves only**: no light falls from them onto the street.
- A house that is built `apart` has the glass of a single house: `glass(true)` in its place lights that.

## Building it again

An editor shows a new version after each change, and mostly one house of 24 is another one, or none. Two objects of the host have
what the next version needs again:

- **`SceneryMemory`** for `growScenery(scenery, { memory })`: the style as it was read, and its houses, as text. A house is made again
  only when the text of the style, what is set (options, looks), what the plot hears or its seed is new. What was wrong with a kept house is said
  again. This is sound because each house has a run of its own: nothing a program leaves behind, in a variable of the file or in a
  prototype, is there in the next run. A house that took more than its 10 s isn't kept. `fachwerk` needs a millisecond for a house
  and is always made anew.
- **`SceneryBuilder`** in the place of `buildScenery`: the shapes of each house in its own coordinates, by its data. Where it stands
  isn't part of that, so a house that is only moved is there already. One that is built `apart` is kept in that form, and every place
  gets a copy: what a host does to its doors and roofs is gone with the next version. The ground stays as well while the hills, ways and plots do.

Both hold what the latest place has and what the last different one had, so that going back costs nothing; what a stopped build had
made is there for the next one. The rest goes. The builder has at most 256 MB (`most`), and `held` says how many bytes it has: 24
houses of `timber`, `coast` or `harbour` are 70 to 110 MB, as much as the place itself, of `fachwerk` 8 MB. The memory has some 25 kB
a house.

**A place is the same with and without them**, to the last bit. `buildScenery` goes the same way, only with nothing kept.

Growing and building work in steps of some milliseconds, with a break after 8 ms in which the page can draw and hear its user. An
`AbortSignal` stops them there, and they reject. With nothing kept, the breaks cost up to a tenth of the time. `build` also paints the textures, step by step: nobody has to call
`finishPainting()`. A place it gives back is complete and belongs to the host, who then takes the one before away and disposes of it.
What stays in one piece: reading a new text of a style (0.1 s), one run of it for one house (10 to 20 ms), and three.js bringing the
new place to the graphics card with the first picture.

## Measured

40 houses, two ways, 120 trees, hills of 4 m; Ryzen 7 7840U, **with other work on it** (load 7 to 10), so times are for comparing.

| | |
| --- | --- |
| Growing; textures; building | 0.3 to 0.4 s; 0.6 to 0.8 s once; 0.7 to 0.9 s |
| Triangles, without the pass for shadows | 214,000: ground 66,000, houses 100,000, trees 38,000, ways 10,000 |
| Draw calls with shadows | 32 |
| A picture on the chip (Radeon 780M, 1920 x 1080): first, then | 0.6 to 0.7 s, 15 to 20 ms |
| A picture on SwiftShader, 960 x 540: first, then | 4.5 s, 0.7 s |

**A style with many parts costs more**: its houses mostly have wings, roofs and zones a shell can't show, so they are built whole. 40
of them are 0.5 to 1.7 million triangles, and building them takes up to 6 times as long as with `fachwerk`. The program itself is the
smaller part of the time.

What is around the houses adds 81,000 triangles and 14 draw calls to that, without the pass for shadows: gardens 37,000, fields 17,000, the
square 15,000, trees of the avenue and lamps 6,000 each; two stalls would be 5,000 more. All of it is merged by surfaces, and most has plain colors,
which are one mesh. As data it is 25 kB. `outside: none` costs nothing.

**A city** of 64 to 80 houses, with all in its streets, grows in 2 to 3 s and is built in 1 to 2.5 s: `downtown` 630,000 triangles, `brownstone` 760,000, `warehouse` 650,000, in some 100 draw calls without the pass for shadows. Of these
115 cars are 105,000, the traffic lights 41,000, what stands on the pavements 52,000. All beyond the last ways, with its trees and cars, is 70,000 of them and 12 draw calls.

Water in a place of 340 m: a sea 6,100 to 7,000 triangles, a river 1,400 to 2,100, a lake 350 to 580, each one draw call, and one more for the bed. As data a river is 5 kB, the others 1 kB,
each with the pieces for its bridge, its jetty and its boats.

**What is drawn of it.** Whoever writes a style or a piece need not think of any of this:

- Round things have as many corners as it takes to be within 2.5 mm of round (`ROUGH`), about a pixel from four metres away. A house
  by itself, and what is built `apart`, has all of them.
- All of one material is one mesh, a `BatchedMesh` of three.js with a part for each block of 40 m. Blocks that are not in the picture are left out,
  and for shadows those that are not in the light. It is one draw call as before. Its points are where they stand in the place, so a host can
  read or hit them as those of any mesh; not all of them are drawn, so `renderer.info` says less than `weightOf`.

| In the picture, triangles | Village, 45 houses | `island`, 48 houses | `downtown`, 100 houses |
| --- | --- | --- | --- |
| From above | 291,000 | 929,000 | 821,000 |
| From the street, with 235,000 of grass around the camera | 487,000 | 646,000 | 746,000 |
| Shapes in memory | 17 MB | 70 MB | 54 MB |

Tried and left out (2026-12-30): parts smaller than a pixel. From above a city has 14 % fewer triangles without them, a village on a hill 34 %; from far away
it is 27 % and 45 %, for two cities in one picture 42 %, and from the street next to nothing. It takes some 115 lines and a size noted at every face. What is far away is still in memory as a whole.

## Later

- **Things outside put elsewhere by hand**, and one more of them: `changes` can only take one away or make it another.
- **A house at any point**, not only on a plot, and one from a file of its own: [a house by itself](house.md) can't be named here yet.
- **More around the houses**: [ideas](ideas.md#more-for-the-ground-of-a-scenery-2026-12-28).
- **More for the ground and the water**: [ideas](ideas.md#more-for-the-ground-of-a-scenery-2026-12-28).
- **For films**: growing house by house, a place by its name for a camera, a way from one to another, falling snow.
- **Options that change the plots**: `room` that depends on them; options in groups, or only with others.
- **Programs for more than one house**: a castle, a quay, or how a place is laid out.
- **A promise over years**, with a `version` that also stands for the layout. Not needed for now.
- **More for a city**: streets that end or bend, a river through it, people on the pavements.
- A street without a square, words for places (`beside: bridge`), surfaces that never repeat.

## Open question

**Does a wall get an optional field for its timber frame?** The frame is a `custom` piece before each wall: valid, and it looks
right, but it is most of a house's JSON (some 11 of 15 kB) and stays behind when somebody moves the wall or puts a window into
it. The beams also have to know the thickness of the wall and of the slab above to meet at the corners and floors. A field would be
there for good. Undecided until people have worked with it.
