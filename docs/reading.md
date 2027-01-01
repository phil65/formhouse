# Papers, and what could be taken from them

A pool of ideas (owner, 2026-12-30), not decided and not promised. Each entry says what the work does, what it could be good for here, what is hard about it, and the smallest test that would tell. How far it was read stands there, too: check a
detail before relying on it. Ideas without a paper of their own are in [generators.md](generators.md) and [ideas.md](ideas.md).

| What | Idea to take | State |
| --- | --- | --- |
| [Trees from a table](#trees-from-a-table) | curved branches by a few numbers for each species | idea, the first one to try for trees |
| [Trees that fill a space](#trees-that-fill-a-space) | crowns that keep clear of a house, climbing plants on a wall | idea |
| [Plants that grow by rules](#plants-that-grow-by-rules) | the spiral of a flower head, compound leaves | idea, cheap |
| [Rooms first, the hallway last](#rooms-first-the-hallway-last) | hallways with a bend, as one more type of plan | idea |
| [Which rooms touch comes first](#which-rooms-touch-comes-first) | patterns of rooms that no cutting gives; neighbours from a sentence | measured: `near` holds, and was mended for two storeys |
| [From few wishes to a whole list of rooms](#a-survey-and-two-of-its-sources) | what goes together is rolled together, not one by one | idea |
| [Three plans, each best at something](#three-plans-each-best-at-something) | show what one gives up for what, not one winner | tried, not in the package: 69 of 100 usual homes have no second plan |
| [Large buildings from real ones](#large-buildings-from-real-ones) | schools, hotels and offices: corridors as streets, rooms as plots | a trial for one storey of a school: `growCorridors` |
| [What comes first in a town](generators.md#what-comes-first) | houses first, or houses and ways in turns | houses first is built: `medina`, a trial with [too much empty ground](https://github.com/phil65/formhouse/issues/192); in turns: idea |

## Floor plans

What there is: `src/scenery/plans` places hall and stairs, divides the rest by cuts, compares 160 of these by costs (sizes, light, garden, short ways, `near` and `away`) and slides walls in the best twelve.

### Rooms first, the hallway last

["A Novel Algorithm for Real-time Procedural Generation of Building Floor Plans"](https://arxiv.org/abs/1211.5842), Mirahmadi and Shami, 2012. Only a summary was read.

- **What it does**: puts the rooms around a living room, finds those one can't get to from there, and leads the shortest corridor along the walls to them.
- **For us**: hallways with a bend and houses around a living room, beside the types `hall`, `corridor`, `open` and `shotgun`, compared by the same costs.
- **Hard**: the corridor is cut out of rooms, which leaves some with an L, and plans know rectangles only. Stairs keep a part of the hall in its place, so houses of one storey first.
- **Smallest test**: ten seeds of a house with three bedrooms beside those of today. [`medina`](layouts.md#the-medina) has the same principle for a town.
- **By the way**: it rolls the number of bedrooms from a census, by how many rooms there are. That could be [weights](weights.md).

### Which rooms touch comes first

["Automated generation of housing layouts using graph-rules"](https://doi.org/10.1016/j.cag.2025.104506), Shiksha, Lohani, Shekhawat, Singh and Agrawal, Computers & Graphics 134, 2026: not open, only what others say of it was read. Of the same group, open and read in part:
[GPLAN](https://arxiv.org/abs/2008.01803) (2020) and [DPLAN](https://arxiv.org/abs/2606.21159) (2026).

- **What it does**: one says which rooms touch and which must not. Rules make whole graphs of neighbours of that, and graph theory makes plans in which those walls are shared, by construction. Sizes come last, from an optimizer.
- **For us**: it gives patterns that cuts can't, such as four rooms in a pinwheel around a fifth. Its own open problem, to pick the good ones among very many, is what our costs do.
- **Rather not the algorithm**: much theory for five to twelve rooms, and nothing for stairs and storeys. Cheaper: a few patterns of rooms as data, pinwheels among them, that get their rooms by the costs there are.
- **Neighbours from a sentence**: "a family that cooks together" says which rooms belong side by side, one question a pair for a [decision model](weights.md). That needs only the `near` of today.

**Is `near` a problem today?** Counted on 2026-12-30, by the warning that two rooms have no common wall wide enough for a door:

| Wishes | Pairs that failed |
| --- | --- |
| ten usual homes, two of them with two storeys, 2 to 4 usual pairs such as kitchen and dining, five seeds each | 0 of 450 |
| ten rooms on one storey, 2 to 4 pairs by chance, 12 lists each | 0 of 108 |
| the same, 6 and 8 pairs | 17 of 168 |
| ten rooms on two storeys, 2 to 4 pairs by chance | 40 of 108 |
| the same, 6 and 8 pairs | 85 of 168 |

So the cuts are not what fails. All 40 of the fourth row, and 83 of the 85 below, were lost before anything was drawn: the rooms had been put on different storeys, and only a study, a sitting room or a store went after its `near`. **Mended the same day**: rooms move or change places
between storeys for it. The same lists with 2 to 4 pairs then fail in 21 of 108, those with 6 pairs in 21 of 72 instead of 41. What is left asks for more than a storey holds, or contradicts itself, and the warning says that.

### Large buildings from real ones

"Procedural generation of realistic building layouts from graphs", master's thesis of Stefano Carideo with Francesco Amigoni and Matteo Luperto, [Politecnico di Milano](https://www.politesi.polimi.it/bitstream/10589/152122/3/2019_12_Carideo.pdf), 2019. The method, the
examples and the conclusions were read.

- **What it does**: takes from a real school or office which rooms are connected and how large they are. The connections are kept strictly, the sizes may differ within limits, and a commercial solver (Gurobi, mixed-integer quadratic programming) places the rectangles, usually
  within a limit of 4 minutes. It finds a plan or it doesn't; rings of rooms are what it fails at. Made for robots to practise in.
- **What its pictures show**: the connections alone make no building. The real school of 7,166 m² is a long corridor with rooms on both sides, a wing across and two halls at the ends. The one made from it has the same connections and nearly the same area, but ragged edges, gaps
  between the rooms and no shape one would recognise. For robots that is enough, to look at it is not.
- **For us, not the solver but the turn of it**: in a large building the corridor is the street and the rooms are the plots. First a skeleton of corridors (one bar, an L, an H, a comb, a ring around a court), then rooms in rows on both sides, large ones at the ends, stairs and toilets where
  corridors meet. That is streets first, where it belongs: such buildings are planned. `plotsBeside` does the same thing outside.
- **What to take from real buildings**: the list of rooms with their sizes, and which kinds lie at the corridor, at the end or behind another room. As data, one for a school, a hotel, an office. We have the room programs `classroom`, `office`, `hotelroom`, `gym` and `library`
  already, and no building they fill.
- **Smallest test**: one storey of a school from a bar and a wing, twelve classrooms, a gym at the end, as a plan with ten seeds. Then stairs and a second storey, which can be the same skeleton again.

**Built on 2026-12-30**, the smallest test and no more: [`growCorridors`](house.md#a-large-building-from-wishes) in `src/scenery/corridors`.

- **The skeleton comes first, as data**: a spine along the street and wings back from it, counted in bays, the width of a classroom. A table says where the spine has rooms: `bar`, `L` and `T` are what was asked for, `U` and `comb` fall out of the same code. Beside each
  corridor lie rows, as plots lie beside a way. Where a wing leaves, the rows of the bar have no outer wall: only rooms nobody stays in go there.
- **What a school is made of is a table** (`kinds.ts`): each kind of room with the metres of corridor it takes and where it lies: in the rows, across the end of a corridor, where corridors meet, at the front door. Rooms go into the rows as houses go on plots: what belongs
  at a place first, then the large ones where they leave whole bays, the rest in the order of the seed. Nothing is solved. It took 300 to 1000 ms at first, nearly all of it for the walk through the finished house; without the walk it takes 10 to 70 ms.
- **What the sheet showed** (`bun scripts/corridors.ts --draw out/school.svg`, ten seeds): each reads as a school at once. One long corridor and one across, classrooms of 57 m² in rows on both sides, the gym as a hall of 237 m² across an end, toilets and stores in the dark
  middle where the wing leaves, the entrance opposite the wing. The outline has six or eight straight walls and no gaps, for every part is as wide as two rows and a corridor. The ten differ in where the wing stands (at either end or between), which corridor ends in
  the gym and where the library lies; only four outlines by size come up among them, so some are siblings.
- **Filled by a host** (18 s for the 19 rooms with a program): a classroom gets a board, the teacher's desk and 13 or 14 desks in rows, the library shelves along its walls and tables at the windows, the gym 25 running machines and 18 mats. So the gym is furnished as a
  fitness room, not as a hall for ball games, and the classrooms have room for more desks. Since then the gym of a school names no program and stays empty.
- **Walked**: from the front door into every room of all ten, 240 ways, the longest 58 m. One such search takes about a second in a house of 1,600 m², so `growCorridors` itself walks nowhere: it asks whether doors lead from the room behind the front
  door into all others (`doors.ts`). In a sweep of 846 schools of all shapes the walk found no room shut and neither did the doors, and with one door taken out they named the same room 107 times of 112.
  The other five are the door of the entrance hall and of a wing with an exit: the walk goes around the house and in there, which is no way through a school.
- **Open**: stairs and a second storey, for which the dark rooms where corridors meet are the place (now storerooms); an H and a ring around a court; a hotel and an office as tables, of which the hotel needs a bath behind each room; room programs for toilets and for a sports hall, which
  are empty rooms now; a style that puts such a building on a plot of a place; the functions of an agent. Until a second storey and a second kind of building have shown what the wishes must say, it is a trial
  in `formhouse/scenery` and its tables are not exported.
- **After a second review**: the roof of a wing reaches a metre over the roof of the bar and is cut at its edge, so no strip of roof lies and counts twice. Where the smallest building doesn't fit the room there is, one with more bays is tried,
  whose wings are longer and whose bar is shorter. A refusal only names a shape that is built for the same wishes, and no wishes make it throw. A storeroom somebody asks for no longer takes the library's place beside the toilets of a bar.
  The warning about storerooms counts those in the dark rows too, beyond the one on each side of a wing that is usual.
- **Toilets at every wing**: at first a `U` and a `comb` had toilets where the first wing leaves and four storerooms at each of the others. Now two are usual at every such place, one on each side of the wing, and who counts
  them gets them in turns around the wings.

### A survey, and two of its sources

["From Algorithms to Architecture: Computational Methods for House Floorplan Generation"](https://link.springer.com/article/10.1007/s42979-024-02907-0), Yenew and Assefa, SN Computer Science 5, 2024. The parts on procedural methods and open problems were read.

Mostly about networks that learn plans from many examples, which need a training set and give plans nobody can edit well: nothing for us. Careful with its part on procedural methods: "growth-based" refers to a paper on data mining (FP-growth), "depth peeling" is a way to draw
glass, and its source for subdivision is about robots finding their way. Take the names of works from it, not what it says of them. Two are worth reading; what stands here is from the survey and from memory:

- **"Computer-Generated Residential Building Layouts"** (Merrell, Schkufza and Koltun, 2010) works in two steps. First a few wishes, such as three bedrooms, become a **whole list**: which rooms, how large, which side by side, with a door or open. A small net of probabilities,
  learnt from real homes, says what goes with what. Then the plan is searched by costs, as ours is.
  - **For us**: the first step. `briefOf` fills up what isn't said by fixed rules (a dining room when 16 m² are left), so homes of one size have the same rooms. And [weights](weights.md) roll each option by itself, so two that are each usual may not go together: rolling one after the
    other, each knowing the last (a large kitchen, so no dining room), is the answer to that.
  - **Where the numbers come from**: no data of ours. A decision model can be asked for each step from a sentence ("This home has a dining room", once with and once without a large kitchen), or somebody writes a small table.
  - **Smallest test**: the lists of rooms for ten seeds of 120 m², today and rolled that way, as text. No drawing needed to see whether they differ in a sensible way.
- **"Procedural Generation of Indoor Environments"** (Rinde and Dahl, 2008) starts from an outline of any shape: corridors along its middle where it is deep enough, then flats, each with a window, then rooms. That goes with [corridors as streets](#large-buildings-from-real-ones), for
  blocks of flats.

### Three plans, each best at something

["Using Algorithms to Optimise Apartment Layouts"](https://www.studiomatrx.org/blog/algorithmic-apartment-layout-optimisation), Studio Matrx, 2026: a blog article, read in full. An overview without a method or results of its own. Its pictures look made by a model, and the numbers in
them (daylight 42 to 78, fitness 18 to 92) have no source in the text: nothing to measure oneself by.

- **The idea worth having** is an old one, the Pareto front: between plans of which each is better at something else there is no best one. One has light in every room and long ways, the other the reverse.
- **For us**: `search` compares 160 plans, adds all costs up to one number, and `growPlan` gives back the first that works. The weights of that sum are our taste. Keeping the sums apart (light and garden, ways and hallway, sizes and proportions) would give three plans out of
  the same search: the best overall, the one with most light, the one with the shortest ways. For an agent or a person that is a choice one can make by looking, and it goes with [many made, the best shown](ideas.md#make-many-show-the-best-2026-12-30).
- **Hard**: they must look different. Three that differ by half a metre are no choice, so the second and third need another type or another order of rooms.
- **Smallest test**: `growPlan` for ten usual homes, three plans each, on one sheet: does one see at once what each is good at?
- **Tried on 2026-12-30, not in the package** ([pull request 93](https://github.com/phil65/formhouse/pull/93), closed): one search by the total, one with light and one with ways counting three times. A second plan had to be better by enough to see and to look different.
  - Of 100 homes 69 have one plan, 29 two, 2 three. Light gives a second one in 7, for the sum knows little of light: the garden and the sun before the living room and the table.
  - Plans with lower costs for ways are paid with sizes: 18 of 26 have a warning, mostly a room below its usual size. Whether one really walks less was not measured.
  - One sees at once that the plans differ, not what each is good at: the sums have to stand beside the drawing.
  - Who wants to choose takes the steps of `growPlan` one by one: [`planLayout` and `scorePlan`](house.md#the-steps-by-themselves), which gives the parts of the sum.
- **Does a better search help?** Tried on 2026-12-30, not taken: rooms are put into the spaces of a division from one start, and two at a time change places while the sum gets lower. With four starts, and sixty for the best twelve, 39 of 100 usual homes came out different, the sum fell from 13.95
  to 12.88 in the mean, and 3 instead of 8 bedrooms were behind another room; `growPlan` took twice as long. A decision model that saw both plans took the old one in 24 of the 39. It had been right about all of 30 plans with their rooms in the wrong places, but it also was sure about two pairs that are nearly the same.
  A program that tries seeds with `mark()`/`back()` and [`growPlan`](house.md#a-floor-plan-from-wishes) gets rid of such bedrooms by its own rule (`through`), so the search stayed as it is.
- **A source to read some day**: "Floor plan generation through a mixed constraint programming-genetic optimization approach" (Laignel and others, 2021), which fills a given outline that is no rectangle. That is what flats in a finished building need. Only its abstract was seen.

## Plants

What there is: `HABITS` in `src/scenery/species.ts` says of each species how high it is, how wide its crown, where its branches begin and how they fork, and `src/build/scenery/growth.ts` builds that from straight pieces. So a tree starts from its size and shape, and whatever replaces a part of it should, too.

### Trees from a table

"Creation and Rendering of Realistic Trees", Weber and Penn, SIGGRAPH 1995. **Not read**: no copy could be fetched on 2027-01-01, and what stands here is from memory. Read it before building on it.

- **What it does**: a table of numbers for each species (shape of the crown, and for each level of branches how many, how long, at which angle, how much they curve and how that varies), and one short recursive program for all of them.
- **For us**: it is the same idea as `HABITS`, with curves. That is [#200](https://github.com/phil65/formhouse/issues/200): branches in several pieces that bend, up for an oak, down for a willow.
- **Hard**: the table is long, and most of it nobody would want to fill in. Only what one sees from a street is worth a field: how much branches bend and which way.
- **Smallest test**: one oak and one willow with bent branches beside those of today, close up, in summer and bare, with the count of triangles.

### Trees that fill a space

["Modeling Trees with a Space Colonization Algorithm"](https://algorithmicbotany.org/papers/colonization.egwnp2007.large.pdf), Runions, Lane and Prusinkiewicz, 2007. The method, the results and the discussion were read. Also an idea in [generators.md](generators.md).

- **What it does**: the crown is a volume full of points. Branches grow towards the points near them, and a point a branch has reached is gone. Few points make an open crown, many a dense one. Branches don't cross, and trees look plausible without leaves.
- **For us**: it starts from the shape of the crown, as we do. Points behind a wall are left out, and the tree grows around the house: the clearance that [#205](https://github.com/phil65/formhouse/issues/205) asks for. Two trees beside each other share the space. With the points on a wall or a pergola it might
  make climbing plants; that is our guess, not in the paper.
- **Hard**: a few seconds to a few minutes for one tree, on a computer of 2007 and mostly by how short the pieces are. So only for the few trees close to the camera. The authors could not make strongly weeping trees with it: nothing for a willow. And "nearest point" decides everything, so positions have to be rounded for the same tree on every machine.
- **Smallest test**: one oak 2 m beside a house wall, with 300 points, bare. Does it keep clear of the wall, does it still look like an oak, and how many milliseconds does it take?

### Plants that grow by rules

["The Algorithmic Beauty of Plants"](https://algorithmicbotany.org/papers/abop/abop.lowquality.pdf), Prusinkiewicz and Lindenmayer, 1990, a book. The contents and the beginning of the chapters on trees and on the arrangement of leaves were read.

- **What it does**: a plant is a text in which rules replace each letter, step by step (an L-system), and the text is drawn as stems, leaves and flowers. A general method with many plants as examples, each with a few rules of its own.
- **For us, not the trees**: the rules come first and the shape is what comes out. An oak 9 m high with a crown of 4.7 m would take much trying, and an agent can't tell from the rules what it will get.
- **What to take is small**: the formula for a sunflower (Vogel, chapter 4): floret number `n` stands at the angle `n` times 137.5° and at the distance `c` times the root of `n`. That is one line for flower heads and rosettes, and the next section has the same on a cylinder, for cones and fruits. Chapter 3 on flower stems and 5.3 on compound leaves are
  worth a look when a garden needs more kinds of plants.
- **Not for branches**: trees had this angle from branch to branch, and with the height it made a visible spiral ([#203](https://github.com/phil65/formhouse/issues/203)).
- **Smallest test**: a sunflower and a houseleek as pieces (`*.prop.ts`), with nothing new in the library.
