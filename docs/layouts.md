# Layouts: how places are laid out

A **layout** says where the streets of a place are, what is left open between them and where houses may stand. It is plain data. An
algorithm makes one from a few words, a person can write one, and everything after it (houses, gardens, trees, lamps, the ground) only
sees the data. Decided 2026-12-30; what is built is said at each point.

## Why

`village` winds up to five ways out of a round square, and `city` is a grid of straight ways. Ten seeds of a village are ten times the same
spider. New kinds of places (an old town, a town on canals, one that climbs a hill) need streets that meet each other, blocks of any shape
and more than one open place. Each kind is an algorithm of its own, and all of them end in the same data.

## The file

```yaml
style: fachwerk
layout: old-town
```

Choose one of `layout`, `village` and `city`. The latter two keep their own plans and limits. Each kind in `LAYOUTS` has
a table of fields shared by the checks and the JSON schema. The short form above uses the defaults. To name the first
two roads and fill more of the town, write the following instead. See also [the riverside town](../examples/old-town.scenery.yaml).

```yaml
style: fachwerk
layout: { kind: old-town, houses: 150, names: [Bridge Street, Church Way] }
```

Without `kind` it is a drawing. Here a lane leaves one road and comes back to the market.

```yaml
style: fachwerk
layout:
  square: [[-14, -9], [14, -9], [14, 9], [-14, 9]]
  ways:
    - { name: High Street, line: [[-172, 0], [172, 0]], is: street, wide: 6 }
    - { name: Mill Lane, line: [[70, 0], [68, 32], [40, 56], [4, 40], [0, 9]] }
  houses: 24
```

- A drawing has either `square` or `open` with the square first. Give each outline once around its edge, in metres east and north.
  A way needs a name and a line. By default it is a lane four metres wide. The reader inserts junctions, infers ends
  and derives ids from names. Use up to 80 ways, 1,200 points along them and 12 km of roads.
- `wide` is the road between kerbs. Add `surface: sett` for cobbles or `walk: [1.5, 2]` for pavements 1.5 m wide
  on the left along the line and 2 m on the right. Plots begin behind them. For paving all the way to the houses
  use `walk: fronts`, with `kerb: 0` to carry the road surface to the walls at one height. See [Streets](streets.md).
- For a continuous shopfront use `frontage: row` and a style that fills the plot, as in the
  [post town](../examples/post-town.scenery.yaml). The setback stays the same all along the street.
  On a straight run the plotter leaves just 5 mm between plots for rounding.
- `houses` is 0 to 200. Laid-out towns default to 90, drawings to all open plots up to 100. If there are too few
  plots you get what fits and a warning. A small ground or a style with large houses can make a big difference.
- To keep a plan, replace the `layout` field in the same scenery with `freezeLayout(grown)`. It includes the plots and
  the canals and streets before natural water cuts them, so the same water can form the same bridges and jetties again.
  To find new ordinary plots after moving a street, remove `plots` only from a drawing without free houses. This works for the `layout` field only.
  `freezeScenery` keeps the houses themselves.

## The data

```ts
type Pavement = number | 'fronts'
interface Streets {
  /** The first is the square inside the ground. */
  open: { id: string; outline: P2[]; is: 'square' | 'green' | 'yard' }[]
  ways: {
    id: string; name: string; line: P2[]; wide: number; is: 'street' | 'lane' | 'alley' | 'footpath' | 'stairs'
    levels?: number[]; until?: string; through?: true
    surface?: Surface; walk?: Pavement | [Pavement, Pavement]; kerb?: number
  }[]
  /** Groups of houses behind a grass verge or a continuous row. */
  frontage?: 'garden' | 'row'
  /** Straight reaches between bends, with a stone wall on each bank. */
  canals?: { id: string; line: P2[]; wide: number; until?: 'river' | 'sea' }[]
  /** Kept free for something large: a church, a gate, a keep. Its front is in the south at rotation 0. */
  sites?: { id: string; is: string; at: P2; rotation: number; half: P2 }[]
  /** Where houses may stand. Left out, they line the ways (`plotsBeside`). From a kind, hills and water are seen to later. */
  plots?: Plot[]
}
```

- **Ways are a network.** `open[0]` is the square anywhere inside the ground (the `square` shorthand places it around `[0, 0]`). A way begins at the square, at another way, or beyond the edge (`through`, entering the ground interior); it ends beyond the edge, or at what `until`
  names: a way, the square, water, or itself, which is a dead end. Every way connects either to the square or to a `through` way reaching the edge, and where two meet they share a point, to the millimetre.
- A **footpath** counts for walking distance, junctions and bridges. No plot faces it and no car parks on it.
  In a drawing give it `is: footpath` and a width such as `wide: 1.9`.
- Each [kind](#the-kinds) looks for one **landmark site** before laying out plots. Pick it by `is`, since
  `id` can have a number added to distinguish it from a way. Its centre is `at`, its half width and half depth
  are `half`, and `rotation` turns its south front towards a way, sometimes a footpath. The site takes
  20 × 20 m or, where space is tight, 18 × 12 m. If neither fits it is left out. It grows as a small park,
  or gets the building that [`landmark`](scenery.md#landmarks) names. A village has a site only with a `landmark`: the same search
  beside its ways (`villageSite`), after its plots are laid out.
- **Blocks are not data**: they are what the network encloses, and `blocksIn(ways)` traces their outlines along the centre lines. It drops blind alleys and the outside face. Where streets encircle the market it counts as a face too.
- **Heights** usually come from the hills. For a town that sets its own heights, give `levels` on every way, one
  number per point in `line`, in metres above the plain (0 to 60). Ways must agree at junctions. Allow at most
  12% rise on a road and 65% between landings on `is: stairs`. Stairs need levels. Each segment has a landing
  at each end (20% of its length, up to 2.8 m) and steps of at most 17 cm. This gives one surface to walk on at a point. Bridges and jetties lie at the height
  of the plain: a way that comes to water has to be down at 0 on both banks, and the check says from where to where.

## From streets to plots

`plotsBeside(streets, room, how)` is shared by all kinds: it walks along both sides of each way and puts one plot after the other, `wall to wall` or with gaps, turned as the way runs
there, away from corners, other ways, open places and sites, and never into another plot. An algorithm decides where streets go; it does not
have to know about roofs that would touch.

Houses fill up by the distance **to walk** from the square, with a head start for quays and for the foot of a hill.
The first 30 houses keep their places when the town grows to 90.

The first way in the list has first choice at a corner, or the lower way on a hill. The plotter checks all four corners against the street widths,
open places and sites, and the full rectangle against other plots. Plots face the local direction of the way. Near the
market, Fachwerk houses fill the width with short eaves. Further out, gaps, plot widths and setbacks grow.
For each front the shorter walk via either end of its segment counts, starting anywhere on the market.

## Free plots

When the position of a finished house is known, put it in `changes` under the plot id with `inPlot: true`.
For example, these are the two entries for a hall in an existing drawing. Replace the abbreviated house
with the finished one.

```yaml
layout:
  plots:
    - { id: hall, free: true, at: [24, 8], rotation: 30, half: [8, 5], height: 2 }
changes:
  hall: { inPlot: true, house: { ... } }
```

The local point `[8, 5]` of the house goes at `[24, 8]` on the map. Give the rotation in degrees and the
height in metres. The two halves may each reach 200 m. Leave `way` out. Free houses stand independently
of `layout.houses` and appear in order of distance from the middle, then id. A drawing can mix them with
ordinary plots. Keep the whole ordinary garden, sites and bridge decks clear of the free house.

Ground rooms, the full thickness of outside walls and shell parts touching the ground determine the
occupied ground. A court stays open. The ground must fit strictly inside the square. A centre line through
a house or two houses overlapping by more than half a metre gives a warning. A street, stair, open place
or quay ends at the outline and resumes on the other side. There is no terrace or door ramp. On sloping
ground expect exposed masonry below the downhill wall and higher ground against the uphill wall.

`grown.regions` gives the pieces and exposed edges. On this ground `heightAt`, `landAt` and `standAt`
return the plot height. The smallest occupied region wins where two overlap. `freezeLayout` keeps `free`.
Setting `changes: { hall: none }` removes the house and frees its ground.

## The old town

Two trade roads meet at the edge of a skewed market. One may fork before it gets there. A fifth road sometimes comes
from a different gate. Each pair of roads acquires shortcuts at its own distances from the market. Some of these
grow another row of lanes further out. Alleys cross between them, sometimes going on out of town. A church and its
paved forecourt take the first suitable site beside one of the older roads. On very small grounds they may have to go without.

With a river on a ground at least 190 m across, the main road leads to a crossing beside the market. The plan leaves
a strip free for the river, runs lanes along the near bank and, from 285 m, gives the bridgehead its own streets.
The far road can fork at the mill or run between workshops. The water search tries four courses within the strip.
The ground rises more gently in the middle. Hills affect plots and heights, while the routes follow the gates and water.

In the centre the last house of a row can take the extra frontage at a crossing. The paving turns along exposed
gable walls. An outer lane with no houses or bridge appears as a narrow path until a house goes up there. Its course
and the plots beside it stay put. `grown.paths` gives the ids of such ways.

## The garden suburb

```yaml
style: suburb
seed: 3
layout: { kind: garden-suburb, houses: 90, names: [Linden Avenue, Orchard Crescent] }
```

The [example](../examples/garden-suburb.scenery.yaml) follows a long park. Try seed 1 for closes, 5 for a winding
road and 8 for an axis. Names go to the high road first, then to the ways in the order they were laid out, walks included.

The high road passes between a common and, on grounds at least 260 m across, a parade of three shops. On each side
of the road a pair of crescents can cross the whole neighbourhood. Otherwise the planner takes the entrances in pairs.
They can join at the back to make a loop or lead to separate closes, often around a little green. Walks join the
arms and lead through the common to the square. With a river on grounds at least 220 m across, the plan leaves
a strip between the arms for the water and takes the high road and walks across it.

With `frontage: garden` neighbours share a plot width and setback in groups of three. At a bend the houses turn
with the road. Opposite rows take turns extending their gardens in two-metre steps, up to three times. Plots stay
rectangular. Where the fronts nearly meet and the gardens fan apart, their hedges can share a rear corner
halfway across the gap. Trees favour the wider patches of spare ground.
The `suburb` style uses a number shared by the street (`plot.street`) to relate roof colours and finishes.
Drives cross the verge between the street trees. The usual `outside` words control the garden borders, lamps,
signs, trees along the streets and number of cars at the kerb. The shops, sheds and swings are pieces.

## The canal city

```yaml
style: harbour
layout: { kind: canals, houses: 110, names: [Market Quay, Exchange Quay] }
```

The market opens onto the oldest canal, with a church court on one side and a bridge to the fish market.
The seed chooses the plan. In one family the town digs polygonal belts around the old harbour. The outer one can
turn back early, and a spoke can become a waterway. In the other, parallel drainage ditches become canals with
a quay on one or both banks. Short cuts join them across the wider blocks. Some alleys end at a wall, others
go on over a footbridge. There can be a timber basin behind the exchange or a cut to the sea. With a river,
the main canal runs out to meet it. A small ground leaves out the outer districts first.

[Harbour](../examples/canals.scenery.yaml) builds narrow rows on plots 6.8 to 9.6 m wide and 17 m deep.
A style can give such a width separately as `room.row`. Quays are ordinary ways, offset from the line of the canal.
Houses take their places by the distance to walk over the bridges. Beyond the first 55 m, each extra metre
counts for 58 cm on a quay so the banks fill ahead of the back lanes. Trees follow the banks past the last
house. Quays have lamps and boats by default.
`outside: { boats: false }` leaves out the barges and rowboats. Harbour brings a sea. Use `water: none` for an
inland town. The canals themselves belong to the layout and stay in either case.

### Drawing canals

```yaml
style: harbour
water: none
layout:
  square: [[-10, -8], [10, -8], [10, 8], [-10, 8]]
  ways:
    - { name: Broad, line: [[-172, 0], [172, 0]] }
  canals:
    - { id: silk, wide: 8, line: [[42, -50], [42, 50]] }
    - { id: spice, wide: 13, line: [[86, -50], [86, 50]] }
    - { id: ferry, wide: 6, line: [[42, 36], [86, 36]] }
```

- Give up to 32 canals, each with its own id, a centre line of 2 to 80 points (320 altogether) and a width of
  2 to 60 m. Keep the banks from folding over at a bend. Canals may meet or cross. Where they join, the water
  is open. Leave the market, other open places, sites and ordinary plots on dry land. A free house can reach into a bank.
- `until: sea` or `until: river` continues the last reach straight into that water once its course is known.
  Include it in `water` and leave room for it beyond the end of the line. `freezeLayout` keeps the original line.
- Cross straight, with land for the bridge at either end and at most 95 m over water. Here Broad gets
  `broad-bridge` and `broad-bridge-2`. A bridge spans the whole crossing even where two canals meet.
- The walls cut the ground vertically to a bed 2 m below water. The coping and paving along them are level.
  `heightAt` gives the bed, `depthAt` the water above it, and `standAt` the deck where there is a bridge.
  Give a way of its own along a quay for houses to face it.

## The hill town

```yaml
style: coast
layout: { kind: hill-town, houses: 105 }
```

In [the seaside example](../examples/hill-town.scenery.yaml), follow Gate Road through the two towers. A cart
can get all the way up to the church on the market. On foot, take the stairs between turns. To name the ways,
give `names` in order from the gate road, then the lanes from the top down, then the flights of steps.

The road lays out the hill. It winds around a knob, stretches along a ridge or doubles back on one face of a
spur. The spacing leaves room for a row of houses. Each turn gives up part of the height, less on a short turn
so the road stays gentle. The stairs join adjacent turns where the climb fits between the landings. Some run
diagonally for a longer tread. With a river the crossing is outside the gate. Below 170 m across there is only
room for one circuit, and the hill is lower.

On a winding hill the flights above the gate line up. Houses start at both ends of the climb. The shorter
of the walk from the square and twice the walk from the gate plus 25 m decides which plot fills next.
The lower lane takes the shelf above it first. The plotter skips a plot if the ground at the middle of
its back edge falls more than 5 m below the front. Trees grow on the banks and unoccupied terraces.

The square is at the highest road level. Between roads the nearer contours count most. Beyond them the ordinary
hills take over. Each plot stands level with the middle of its front, with a stone wall holding up the low side.
The ground grid is cut below these surfaces so a cell can straddle a vertical wall. Pass the grown place to
`heightAt` and `standAt` so they have the plots, paving and treads as well as the grid. Keeping the heights
on the ways lets a drawing keep all this with `freezeLayout`, without a separate terrain file.

## The medina

```yaml
style: island
layout: { kind: medina, houses: 100, names: [Gate Street, Bakers Way] }
```

The other kinds draw their streets and line them with plots. Here the houses come first, and the lanes are read out of the
gaps between them. See [the example](../examples/medina.scenery.yaml). The idea is the "beady ring" of Hillier and Hanson
(*The Social Logic of Space*): each new building brings a bit of open ground that has to touch the open ground there is.

1. Before any house there are the square, three or four streets from the gates to it, and the court beside one of them.
2. Each step tries 18 spots: one at a street, the others beside a house that stands, behind it, across the lane, at its end
   or round the corner. A spot counts if the house has room and one can walk from its doorstep, 2.3 m wide, to a street, to
   the square or to another doorstep. Shared walls and a short way from the middle count for it, and so does leading a lane
   round a corner. The best gets the house, until there are 200 or nothing has fitted for 60 steps.
3. `gaps.ts` looks for the shortest way from each door to the streets, the longest first. The others join it where they
   meet it. Up to nine links go through where two lanes come close and the way round is over 60 m. The rest stay blind.
4. A lane is as wide as its narrowest spot, 1.6 to 3.6 m, mostly around 2 m. A house that a lane can't get past is
   taken away again. Each plot belongs to the way before its front.

Names go to the streets from the gates first. It has all its plots however many houses a place asks for, so one more moves
nothing. The land behind the rows is not all filled: over ten seeds there are 28 to 36 houses per hectare, a little less than in an old town,
in dense clumps with gaps between them. Styles that fill their plot (`island`) look closer than those that don't (`adobe`).

With a river the place stays on one bank and the first street crosses it. A sea gets a side without a gate. Both leave less
room: beside a river there were plots for 68 to 180 houses, with a sea as well for 54 to 114, and for fewer where a style has large
plots (`suburb`). On hills a plot on too steep a spot is left out. The plots have the width and depth of the style of the place, also
where `changes` gives a lane another one. It takes longer than the others, about a quarter of a second.

## What an algorithm keeps to

- Return `Streets` from a file under `src/scenery/layouts/`. The table passes `Ask` and the requested names.
  Use the seed in `Ask` with the named dice in `dice.ts`, as villages and cities do. This keeps the same source of
  chance for streets and plots without a second dice interface. No three.js, `Math.random` or `Math.hypot`.
- Use a fixed amount of work. The target for a layout of 100 houses with a river is under 300 ms.
- One more house or a different name moves no street. The house count comes into play once the plots are in walking order.
- Its entry in `LAYOUTS` has a `meta` with a line, roles and tags, [as every file has](programs.md#what-a-file-says-about-itself).
- Ids stay with their way. Plots take its id, side and number. Left and right follow the line from first point to last.

## How one is judged

By eye and by numbers, both on **ten seeds**, never on one.

- `formshot x.scenery.yaml --view map --row '{seed: 1}' …` draws ten plans in some seconds.
- `bun scripts/layouts.ts <file> --seeds 10` prints a line for each seed, the numbers of `measureLayout(grown, ids)`: houses that found a place, crossings, dead ends,
  how crooked the ways are, closed loops, the share of the ways that has houses, the furthest walk to the square, and milliseconds. The village and the city are in it for comparison.
- `test/layouts.test.ts` holds for every kind, every seed and several styles: no plots meet, none lies on a way, all ways are connected to the square, every front is at its way,
  as many houses as asked for (or a warning), the same twice.

## The kinds

| Kind | Idea | State | Landmark site (`is`) |
| --- | --- | --- | --- |
| `old-town` | trade roads, a market and successive shortcuts between the roads | built | `axis` near the head of a shortcut |
| `canals` | canal belts or long islands, quays and stone bridges | built | `quay` towards the end of the harbour |
| `river-city` | streets follow a field that bends with the water, boulevards, quays | | |
| `hill-town` | a winding road from the gate to the hilltop church, with steps between terraces | built | `hilltop` near the summit |
| `garden-suburb` | crescents, loops and closes with shorter walks between gardens | built | `green` near the common |
| `medina` | houses first, lanes in the gaps between them, many of them blind | built, a trial | `court` beside a street near the square |
| `spiral`, `stacked`, `crater`, `islands` | places nobody has seen | need levels, or water of their own | |
