# Other ways to generate

Ideas to explore some time, not decided and not promised (2026-12-29). Written from memory: the works named here are places to start
reading, check them before relying on a detail.

## What there is today

Houses, places and rooms are **calculated**: the code says what the structure is (ways, blocks between them, houses wall to wall, higher
towards the middle), and chance only picks within that. Each decision has dice of its own by name (`chance(seed, block, side, 3, 'wide')`), so one
change leaves the others as they are. That is close to shape grammars and subdivision, written as ordinary code.

It is good at exact sizes, doors that work, limits for a whole place and ids that stay. It is not good at surprise, or at anything crooked.

Several approaches may stand side by side, each for what it is good at. For places the seam is there: `villageOf` and `cityOf` both return a
`Plan` (`src/scenery/layout.ts`), and nothing after that asks which of them it was.

## What comes first

Added on 2026-12-30, after a talk with the owner; the works were looked up, not read in full. What an algorithm decides first looks meant, and the rest is what is left over. Every place of today decides its **streets first**, then plots, then houses,
and so all of them look planned. The other orders give other kinds of places:

| First | What it gives | Where to read | Here |
| --- | --- | --- | --- |
| Streets | planned towns, suburbs | "Procedural Modeling of Cities" (Parish and Müller, 2001) | all [layouts](layouts.md) |
| Houses | a medina, a mountain village: the lanes are what is left between the houses | the "beady ring" in "The Social Logic of Space" (Hillier and Hanson, 1984): each house brings a piece of open ground, which joins that of the others | built as a trial: [`medina`](layouts.md#the-medina) |
| Houses and ways in turns | a hamlet in the hills: a house looks for a good spot, the way there is made, the next house uses it | ["Procedural Generation of Villages on Arbitrary Terrains"](https://inria.hal.science/hal-00694525v1) (Emilien and others, 2012) | idea, see below |
| Quarters | a walled town: cells first, then walls, gates and main roads, small streets where a cell is cut up | [TownGeneratorOS](https://github.com/watabou/TownGeneratorOS) (Watabou) | idea |
| Squares and lines of sight | a baroque city: churches and squares first, straight avenues from one to the next | Rome under Sixtus V | idea |
| Mass | houses piled on each other; fronts, stairs and arches follow from what is next to them | [Townscaper](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making) (Oskar Stålberg) | breaks with one house a plot: rather a project of its own |
| The goal | "nobody walks more than five minutes to the square", and a search for a plan that does it | "Inverse Design of Urban Procedural Models" (Vanegas and others, 2012) | [floor plans from wishes](house.md) are searched that way; a town is not |

After houses first, these look best:

1. **In turns**, for places on a slope or a coast. A map says how good each spot is for each kind of building: near the water, near others, high up, flat. Which of these counts how much depends on the kind of village, and that is
   a question a [decision model](weights.md) can answer from a sentence ("Fishermen live here"), before anything grows. To solve: each house changes the map for the next, so one more house must come last and move none.
2. **Squares and lines of sight**: few lines of code, for the network and the plotter of today can do the rest. The `landmark` sites are the ends of the avenues.
3. **Quarters** with a wall. It needs a wall that runs along a line; today there are only the gate and the tower of `hill-town`, each on a site.

The same question inside a house, rooms or neighbours before the hallway, is in [reading.md](reading.md), with the papers it comes from.

Each is worth a look only if ten maps beside those of `old-town` show another kind of place.

## First: a layout as data in the file

Built since then, as [layouts](layouts.md). What it was for:

Ways and plots with ids, written by hand or frozen from an algorithm. Today `freezeScenery` keeps houses only; ways and plots always follow from
the file's few lines. Whatever grows a layout should end in such data: it is small, one can edit it, and houses, trees and cars still follow from
the lines, so another style or season stays one line. It is worth having without any new algorithm: somebody draws a street map, and it is filled
with houses. It changes the format, so it needs a design of its own first.

## Worth trying, the best first

1. **An old town by simulated settlers.** People walk between a well, a church, a gate and a bridge; paths wear in where many walk, houses line up
   along them, later ones fill the gaps. It gives crooked lanes, dead ends and yards for a reason, and directly as ways and plots, not as cells.
   To solve: lanes that are wide enough, plots a style can use, an end after a fixed number of steps. Judge ten seeds beside the village's.
2. **A town that ages by rewrite rules**: tried, see [below](#a-town-that-ages). The same way of working might do for caves, ruins and what spreads: ivy, moss, the edge of a wood.
3. **Furniture by optimization.** Score a furnished room (free ways, light at the desk, the sofa faces the television, nothing before a window),
   move things a little, keep what is better. It could start from what `growInsides` makes, so the rules of today stay the first draft. To solve: the
   same result on every machine, and a fixed number of steps instead of a time limit. Read: "Make it Home" (Yu and others, 2011), "Interactive Furniture
   Layout Using Interior Design Guidelines" (Merrell and others, 2011).
4. **Trees with real branches by space colonization.** Points fill the crown, branches grow towards the nearest and use them up. For the few trees a
   camera stands next to; those of today stay for all others. Read: "Modeling Trees with a Space Colonization Algorithm" (Runions and others, 2007).

## A town that ages

Tried on 2026-12-30 with [a script](https://github.com/phil65/formhouse/pull/88) that isn't kept, as a gradient does as well. Each house is made from its plot alone and never knows another one, so nothing spreads: decay is one word for the whole town. The idea to change that is from
[MarkovJunior](https://github.com/mxgmn/MarkovJunior), an ordered list of rules that react to what earlier ones did. There is no grid here: the cells are the plots, and neighbours are next to each other, across the way or round the corner.

It ran once over the finished town, thirty years, and wrote ordinary `changes`: `condition` for a house, `none` for a gap, and as many fewer `houses`, so that none comes at the end instead. What the author has said stays, and where he says something about a
plot, its way or its block, no gap comes. Every year each rule looks at every plot, in this order. The weight is the chance in a year where all speaks for it:

| Rule | Weight |
| --- | --- |
| People leave the far ends of the town first. | 0.08 |
| Nobody stays long beside an empty house. | 0.12 |
| Somebody always comes back to the square. | 0.3 |
| Empty houses lose their paint, and then their windows. | 0.25 |
| Nobody paints a house beside a ruin. | 0.2 |
| Empty houses are left to fall down here. | 0.1 |

Does it look better? Two controls have as many houses of each condition and as many gaps on other plots: scattered by chance, or graded, the worse ones further from the square, with some chance in it. Tried with one style and
one kind of town, the main street of `frontier` with 28 houses, seeds 1 to 10, and looked at by few:

- **Better than scattered**, most of all from the street: people live around the square and the street goes grey further out, as in [the example](../examples/fading-town.scenery.yaml). Scattered, boarded-up shops stand at the square in seven of ten
  seeds, and fresh paint at the end of the road. From above one sees mostly roofs, and there the difference is small.
- **Hardly different from graded.** From the square both look nearly the same, further out they differ without one being the better. With names hidden, on eight new seeds and four street views each, the coordinating agent took the history for the other one in three of eight: that is guessing.
- **The rules do leave something of their own**: one end of the street dies and the other lives on. Of two houses about as far from the square, those at the same end are more alike than those at opposite ends, 0.63 against 0.79 steps apart on average
  (kept, weathered, abandoned, gone; main street, 60 seeds). Graded it makes no such difference, 0.52 against 0.49. It is easier to measure than to see.

So most of what one sees here is the distance from the square, and for a fading main street a gradient would do, in a few lines and without rules. That says nothing about other places. Rules may be worth more where one sees what caused what: a fire that
jumps from roof to roof, a flood along a river. Not tried.

## The rest of the field

| Approach | Idea | Where it could fit here |
| --- | --- | --- |
| Shape grammars | shapes are split and replaced: front, storeys, windows. "Procedural Modeling of Buildings" (Müller and others, 2006), CityEngine | styles do it as code already; perhaps a small helper for fronts |
| L-systems | rewrite rules that branch. "Procedural Modeling of Cities" (Parish and Müller, 2001) | climbing plants, ways that branch |
| Noise and erosion | soft randomness, then water that carries soil away | hills with valleys, the ranges on the horizon |
| Voronoi, subdivision | land is cut into cells, then into plots | quarters and plots of an old town, together with 1 |
| Tensor fields | streets follow a field of directions. "Interactive Procedural Street Modeling" (Chen and others, 2008) | a city that bends along a river or a coast |
| [Wave Function Collapse](https://github.com/mxgmn/WaveFunctionCollapse) | tiles, and rules which of them fit together | castles, harbours, walls made of a few pieces |
| Cellular automata | cells react to their neighbours | caves |
| Constraint solvers | say what must hold, and a solver finds it | floor plans from wishes |
| Machine learning | learns from examples | nothing for now: large, and hard to edit afterwards |

## Words into weights

What decision models could do here, and the plan for it: [weights.md](weights.md).

## A thing that is built before one's eyes

An idea of the owner (2026-12-30), after the decision models; the first step is built, the others are not. Programs run in psychoscript, which can stop a run, save it as bytes and go on later. Most of this doesn't need it:
every `part(…)` and `thing(…)` is a call to the host, so parts come in order, each with its name and its line.

1. **Time-lapse**: a chair puts itself together, a house rises, a town grows from its square outwards. An order as data beside the parts, houses and trees, and formshot films it. Houses and
   towns are sorted by what a thing is (foundation, walls, roof; the old middle first), as the order in the code is often by chance. Where the algorithm has a story of its own (`old-town` by
   walking distance, branches of trees) it is that one. In an app only when somebody asks for it. The smallest step, and the first. Built, see [below](#the-time-lapse-as-it-is-built).
2. **Seeing an agent build**: parts show while it still writes the program. Not clear yet: code that is half there has to run up to its last whole statement.
3. **Code and picture**: a click on a leg shows its line, and a slider goes through the program, for an editor and for an agent that looks for the step that went wrong.

Not worth it: to stop halfway and go on in several ways. A program takes milliseconds, so it just runs again with other dice.

### The time-lapse as it is built

Two halves (2026-12-30). The order is plain data, worked out from what is there and never stored: a list of steps, each with the id of a thing, what it is (`kind`), the work it is part
of (`step`) and `at`, the share of the whole from which on it is there. It has no seconds: a host has the clock, and one that wants other times takes the list and sets `at` itself. `showBuilt(built, order, share)`
in `formhouse/three` shows of something that was built what is there by a share. The picture depends on that number alone ([the one rule](architecture.md#the-one-rule)), and nothing is taken out of the scene.

| | The order | Which story | What shows one by one |
| --- | --- | --- | --- |
| A piece | `partOrder(object)` | the list of its parts, which is as its file gave them back; what it puts on itself comes after its own parts | nothing in a piece as it is built, one mesh for each material; `buildInParts` builds a group for each name of a part, with the same builder: all of them there are the same picture |
| A house | `buildOrder(house)` | by what a thing is: of each storey from the bottom the slab, the walls, their openings and the stairs up; the roofs with what is on them; what is fixed to the house outside (beams, a porch, a wreath); cables and pipes; what stands inside; the garden | every room, wall, opening, roof, thing on a roof, zone and object: each is a group of its own with its id |
| A place | `growthOrder(grown)` | that of its layout: `plots` are in the order in which they get their houses, and the grown place keeps it | houses and things outside that were built `apart` |

- **Within a step** a house goes by where things are, never by the file: outer walls once around the house against the clock, from the wall with the front door; rooms, inner walls, furniture and the garden from the
  front door outwards; in a room what lies on the floor, what stands on it, what hangs on a wall, what hangs from the ceiling; what stands on a thing right after it; the lower roof first.
  Outside, what stands on a thing is fixed to the house or of the garden as that thing is: a pot on a bench at the wall comes with the bench. The storeys go from the bottom, also in a house from when a cellar
  came last in the file. Without a front door the front is in the south. The id decides between two that are alike, between two outer doors that may both be the front door, too.
- **Which house.** The order is of the house it is given: take it from the one that is drawn, filled as that one is. The things of a room that furnishes itself are only in the filled house, and a piece from a
  file that says no size counts as half a metre wide until it is filled, so a deep porch may be of the garden before and fixed to the house after.
- **Which layout has which story.** All of them hand out their plots in an order of their own, so none needs a rule here. `village`: around the square, then by how far along its way a plot is. `city`: by the distance from the square.
  `old-town`, `garden-suburb`, `medina` and a drawing: by the way to walk from the square. `canals`: the same, over the bridges, the quays ahead of the lanes behind them. `hill-town`: from the square and from the gate at once.
  What a medina did before that, house by house, is not in the data any more: its plots are in walking order as all others.
- **A way** comes before the first house at it, or once the houses have got as far out as its nearest point: the roads through the square are the first of all. Its bridges and jetties come with it.
  A landmark and the houses beyond the last ways of a city are in no row of plots: each comes once the houses have got as far out as it stands. Things outside and trees come after the houses, from the square outwards.
  A tree has no id: its step has its number in `grown.trees`.
- **How long each takes** is a small table, so that a house isn't over before its chairs have begun: a slab, a wall or a staircase 2, a roof 6, everything else of a house 1; a way 4 and each of its bridges
  and jetties 4 again, a house 8, a landmark 16, any other thing outside 1, a tree a half.
- **What is not in it**: floors, fuses, plans to draw over and films of a house; water, fields and gardens of a place. They are no things one builds, or they are land.

What can't be shown one by one, and why:

- **The parts of a piece** in a house or a place: `buildObject` merges them into one mesh for each material.
- **Most of a place**: houses that are not `apart` are merged with the things outside into few meshes by material and by squares of 40 m, trees are instances of one mesh for each kind, and a way is a mesh of its own
  but has no id. So a place for a time-lapse has all its houses `apart`: an old town of 40 houses took 5 s to build and 5,400 draw calls, which is fine for a film and too much for a page. Ways, trees and merged
  things stand from the start. To show these, the builder would have to mark the ways and keep which points of a merged mesh belong to which house: not done.
- **Cables** are in the order of a house, but the stage draws them in a layer of its own, which `showBuilt` doesn't know.
- **The shadows of a storey that is cut open**, with the real sun: the stage takes them from the whole house, which it builds with the first picture that needs it. Built after `showBuilt` it is all there for
  that one picture, so a host calls `stage.structure()` first. The stage could build it when it is told the view; that is a change for all its hosts and not made here.
- **Lamps**: `showBuilt` leaves them alone, so one shines before it is there. A stage counts its lights and the card learns every other number anew; that a lamp goes on when it is built is an entry in a timeline, not a matter of the order.

Open: a soft appearance (a wall that rises, a thing that grows); a camera that follows what is built just now (a step has its id, `boundsOf` finds it); branches of a tree in the order they grew; formshot filming it.
Looked at once in a browser: a furnished house at some shares from outside and into its ground floor from above, and an old town at six; a cabinet of wood and one of tiles at twice their width, built in one and in parts;
the shadows in a ground floor after a change to the walls, with `stage.structure()` before `showBuilt` and without.

## What any of them has to keep to

- The same file gives the same place, on every machine and in every engine (see `src/scenery/dice.ts`).
- It ends after a known amount of work.
- It ends in plain data with ids that `changes` can name.
- An agent can get a good first version from a few lines, without knowing the algorithm.
