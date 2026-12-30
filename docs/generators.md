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

## First: a layout as data in the file

Ways and plots with ids, written by hand or frozen from an algorithm. Today `freezeScenery` keeps houses only; ways and plots always follow from
the file's few lines. Whatever grows a layout should end in such data: it is small, one can edit it, and houses, trees and cars still follow from
the lines, so another style or season stays one line. It is worth having without any new algorithm: somebody draws a street map, and it is filled
with houses. It changes the format, so it needs a design of its own first.

## Worth trying, the best first

1. **An old town by simulated settlers.** People walk between a well, a church, a gate and a bridge; paths wear in where many walk, houses line up
   along them, later ones fill the gaps. It gives crooked lanes, dead ends and yards for a reason, and directly as ways and plots, not as cells.
   To solve: lanes that are wide enough, plots a style can use, an end after a fixed number of steps. Judge ten seeds beside the village's.
2. **An old town by rewrite rules**, the other candidate for the same place: a small rule engine on a coarse grid (lane, house, yard), the result
   turned into ways and plots. [MarkovJunior](https://github.com/mxgmn/MarkovJunior) (MIT) is the model: an ordered list of rules, the first that matches is
   applied at a random match until none does. Rules are short, but it is hard to foresee what one will do. The same engine would do for caves,
   ruins and what spreads: ivy, moss, the edge of a wood. Not for houses, furniture and grids.
3. **Furniture by optimization.** Score a furnished room (free ways, light at the desk, the sofa faces the television, nothing before a window),
   move things a little, keep what is better. It could start from what `growInsides` makes, so the rules of today stay the first draft. To solve: the
   same result on every machine, and a fixed number of steps instead of a time limit. Read: "Make it Home" (Yu and others, 2011), "Interactive Furniture
   Layout Using Interior Design Guidelines" (Merrell and others, 2011).
4. **Trees with real branches by space colonization.** Points fill the crown, branches grow towards the nearest and use them up. For the few trees a
   camera stands next to; those of today stay for all others. Read: "Modeling Trees with a Space Colonization Algorithm" (Runions and others, 2007).

## The rest of the field

| Approach | Idea | Where it could fit here |
| --- | --- | --- |
| Shape grammars | shapes are split and replaced: front, storeys, windows. "Procedural Modeling of Buildings" (Müller and others, 2006), CityEngine | styles do it as code already; perhaps a small helper for fronts |
| L-systems | rewrite rules that branch. "Procedural Modeling of Cities" (Parish and Müller, 2001) | climbing plants, ways that branch |
| Noise and erosion | soft randomness, then water that carries soil away | hills with valleys, the ranges on the horizon |
| Voronoi, subdivision | land is cut into cells, then into plots | quarters and plots of an old town, together with 1 or 2 |
| Tensor fields | streets follow a field of directions. "Interactive Procedural Street Modeling" (Chen and others, 2008) | a city that bends along a river or a coast |
| [Wave Function Collapse](https://github.com/mxgmn/WaveFunctionCollapse) | tiles, and rules which of them fit together | castles, harbours, walls made of a few pieces |
| Cellular automata | cells react to their neighbours | caves |
| Constraint solvers | say what must hold, and a solver finds it | floor plans from wishes |
| Machine learning | learns from examples | nothing for now: large, and hard to edit afterwards |

## Words into weights: decision models

An idea of the owner, tried once on 2026-12-30, nothing built. A [decision model](https://openrouter.ai/docs/guides/features/decisions) answers typed questions about a text or a picture with
probabilities, in about half a second and for some 0.00002 dollars.

- **Weights for the dice.** "A gold rush town in a desert, abandoned for ten years": the houses at the square are empty (0.62 to 0.95 with three models), the climate is arid, tables are rough
  planks. An Italian square gets cafés, wizards taverns and bookshops. The model says how likely each value of an option is, the dice pick one for each house: so a town is varied and still of one
  kind. The weights are written into the file, once; nothing is asked while something grows. What formhouse needs for that is only that an option may be given as weights, and that is of use to agents, too.
- **A first look at many seeds.** Seven pictures of rooms: three models named the room right in all they took, and all three found the one that is half empty (`tavern`, large) the emptiest. The levels
  lie close together (1.0 against 1.2 to 1.8 of 3), and "believable" told little. Good enough to pick from 100 seeds the ten somebody should look at, not to judge.
- **Not** for where things stand: it knows no metres and nothing of what it said before. And never in formhouse itself, which asks no network: a host or a script does.

## A thing that is built before one's eyes

An idea of the owner (2026-12-30), after the decision models; nothing built. Programs run in psychoscript, which can stop a run, save it as bytes and go on later. Most of this doesn't need it:
every `part(…)` and `thing(…)` is a call to the host, so parts come in order, each with its name and its line.

1. **Time-lapse**: a chair puts itself together, a house rises, a town grows from its square outwards. An order as data beside the parts, houses and trees, and formshot films it. Houses and
   towns are sorted by what a thing is (foundation, walls, roof; the old middle first), as the order in the code is often by chance. Where the algorithm has a story of its own (`old-town` by
   walking distance, branches of trees) it is that one. In an app only when somebody asks for it. The smallest step, and the first.
2. **Seeing an agent build**: parts show while it still writes the program. Not clear yet: code that is half there has to run up to its last whole statement.
3. **Code and picture**: a click on a leg shows its line, and a slider goes through the program, for an editor and for an agent that looks for the step that went wrong.

Not worth it: to stop halfway and go on in several ways. A program takes milliseconds, so it just runs again with other dice.

## What any of them has to keep to

- The same file gives the same place, on every machine and in every engine (see `src/scenery/dice.ts`).
- It ends after a known amount of work.
- It ends in plain data with ids that `changes` can name.
- An agent can get a good first version from a few lines, without knowing the algorithm.
