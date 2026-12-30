# Papers, and what could be taken from them

A pool of ideas (owner, 2026-12-30), not decided and not promised. Each entry says what the work does, what it could be good for here, what is hard about it, and the smallest test that would tell. How far it was read stands there, too: check a
detail before relying on it. Ideas without a paper of their own are in [generators.md](generators.md) and [ideas.md](ideas.md).

| What | Idea to take | State |
| --- | --- | --- |
| [Rooms first, the hallway last](#rooms-first-the-hallway-last) | hallways with a bend, as one more type of plan | idea |
| [Which rooms touch comes first](#which-rooms-touch-comes-first) | patterns of rooms that no cutting gives; neighbours from a sentence | measured: `near` holds, and was mended for two storeys |
| [From few wishes to a whole list of rooms](#a-survey-and-two-of-its-sources) | what goes together is rolled together, not one by one | idea |
| [Three plans, each best at something](#three-plans-each-best-at-something) | show what one gives up for what, not one winner | tried, not in the package: of 100 usual homes 69 have no second plan. `growPlan`'s own search comes first |
| [Large buildings from real ones](#large-buildings-from-real-ones) | schools, hotels and offices: corridors as streets, rooms as plots | idea |
| [What comes first in a town](generators.md#what-comes-first) | houses first, or houses and ways in turns | `medina` is being tried |

## Floor plans

What there is: `src/scenery/plans` places hall and stairs, divides the rest by cuts, compares 160 of these by costs (sizes, light, garden, short ways, `near` and `away`) and slides walls in the best twelve.

### Rooms first, the hallway last

["A Novel Algorithm for Real-time Procedural Generation of Building Floor Plans"](https://arxiv.org/abs/1211.5842), Mirahmadi and Shami, 2012. Only a summary was read.

- **What it does**: puts the rooms around a living room, finds those one can't get to from there, and leads the shortest corridor along the walls to them.
- **For us**: hallways with a bend and houses around a living room, beside the types `hall`, `corridor`, `open` and `shotgun`, compared by the same costs.
- **Hard**: the corridor is cut out of rooms, which leaves some with an L, and plans know rectangles only. Stairs keep a part of the hall in its place, so houses of one storey first.
- **Smallest test**: ten seeds of a house with three bedrooms beside those of today. After `medina`, which tries the same principle.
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
- **A source to read some day**: "Floor plan generation through a mixed constraint programming-genetic optimization approach" (Laignel and others, 2021), which fills a given outline that is no rectangle. That is what flats in a finished building need. Only its abstract was seen.

**Tried on 2026-12-30, and not in the package**: `growPlans` in `src/scenery/plans` takes the wishes of `growPlan` and gives up to three plans, each with its house, its problems and its costs in four sums: the house of `growPlan`, one with more light, one with lower costs for ways.
A `search` that is given a score keeps the four sums beside the total (`sizes`, `light`, `ways` and the `rest`). `growPlans` searches by the total that way, and twice more with light or with ways counting three times. A plan of those comes back when it is better by enough to see
(light by one point, ways by three), gives up no more than three points elsewhere for each one it gains, and looks different: another type, or a third of the rooms elsewhere.

**`growPlan` gives the houses it gave before, bit for bit**, and its search keeps no sums: without a score it goes by the total alone. The proof is `bun scripts/plans.ts --grow --seeds 11`, which prints a hash of all that `growPlan` gives for ten usual homes with eleven seeds: it ends
`sha256 c77e670a2d4afd5a18e0e1c9887b966a719a069cd4ab6aaf39801c979cb31b6b` here and with the `src` of main at cff98d8 (0.36.0). That mode of the script needs nothing of the trial, so it runs on a checkout without it. The tests compare `growPlans` with the `growPlan` beside it, which says nothing about main.

**The smallest test**, `bun scripts/plans.ts --three out/three.svg`: ten usual homes from 60 to 150 m², two of them with two storeys, a row each with its plans, the garden, the sun and the street marked, and what each plan has more or less of than the first. Seed 1 is the sheet
that was looked at; `--seeds 10` gives the numbers.

| | The sheet, 10 homes | 100 homes |
| --- | --- | --- |
| three plans | 0 | 2 |
| two | 4 | 29 |
| one | 6 | 69 |
| a plan for light | 1 | 7 |
| a plan for ways | 3 | 26 |

**Where the numbers are from**: the script prints the table, how many of the other plans have warnings, how many have the lower total, and the time of a call. Everything else below was counted once on 2026-12-30, with scripts that were thrown away and a copy of `search.ts` with
counters in it. Neither is in the repository, and the copy was of an earlier state of the trial: nobody can run those counts again as they were. They are marked "counted once" and are a first look, not a result.

- **Does one see at once what each is good at? Only in part.** That they are other plans one sees at once: where there is a second one, rooms lie elsewhere, and with the garden marked one sees the living room at it. Lower costs for ways one doesn't see, so the sums have to stand
  beside the drawing. Counted once: 12 of the 26 plans for ways are open where the first has a hall, and their hall is smaller by 0.6 m² in the mean, by more than one in 10 of 26.
- **Whether the ways are shorter was not measured.** The sum for ways is costs of getting about, not metres walked: the hall, doors between rooms, how far a bed is from a bath, and two points for each wall of an open living room that is wide enough for a door, with a door in it or
  not. Two such walls are four points, more than the three a plan for ways needs, and no way is shorter for them. `findWay` could say how far one walks from the front door into each room of both plans; that was not done. Until then these are plans with lower costs for ways.
- **Mostly there is no choice**: 69 homes of 100 have one plan. Counted once, why: in 79 of 100 homes no plan of the search for light gains a point on the first, and in 69 none of the search for ways gains three. What gains but costs more than three times as much elsewhere is
  13 for light and 4 for ways. The test of looking different left 2 of the 200 searches without a plan, so it is not why. A couple's home, one for three, and two storeys with four rooms each had one plan with every seed.
- **Light rarely differs because the sum knows little**: the garden and the sun before the living room and the table, nothing else. Where no wish says otherwise the garden is behind the house and the sun in the south. With the street to the south they then lie on opposite sides,
  so one point stays whatever the plan. A wish can change that: the home of 85 m² has its garden in the east, where a living room in the south-east corner has both. 5 of the 7 plans for light are the home with a dining room, where the first has kitchen and table at the garden
  and the living room in the middle.
- **Lower costs for ways are paid with sizes**: 18 of the 26 have a warning, nearly always a room below its usual size. None of the 7 plans for light has one. A living room one walks through and a child's room of 6 m² is a choice, though not one many would take.
- **Not exported, and why**: 69 calls of 100 give no choice, light gives a second plan in 7 homes of 100, and 18 of the 26 plans for ways come with a warning. That is not worth names in the API of the package. So `growPlans` is in no entry and in no tool of an agent: the sheet and
  `test/three-plans.test.ts` reach it in its folder.
- **The time is not why**: a call takes 1.5 to 1.7 times as long as `growPlan`: 249 and 274 ms a home with `--three` against 164 and 159 with `--grow`, twice over the 100 homes on a busy machine. Counted once: the 160 divisions that three searches could share are a seventh of
  a search, and a search is a sixth of `growPlan`, so handing them on would save 3% of a call. Most of the time is the walk from the front door into every room of each house that is drawn.
- **What the sums cost `growPlan`**: little, and now less. When every search kept them, a search took 2.4% longer than on main: the median of twelve comparisons that alternate home by home, each between -0.4% and +5.8% on a machine that others used. A search is a sixth of
  `growPlan`, 25 ms of 141, so that was under half a percent of a call. Now the search of `growPlan` keeps no sums. What is left of the trial in its way is one function that hands each cost on and one that says what a plan is worth. Six comparisons of that gave 1.9%, between
  -1.8% and +4.3%: not told apart from nothing, nor from before.

**What has to come first is the search of `growPlan` itself.** The most useful thing the sheet showed is about the one plan everybody gets:

- **The search misses fits**: 11 of the 33 other plans have the lower total as well, so they are better by our own taste. The script counts that by the totals as the search added them up, not by rounded sums; the two nearest totals are 0.33 points apart. Counted once: in all 11
  the house of `growPlan` was the first of its search, and the other plan cost less than anything in it. Over all 100 homes one of the two other searches finds a lower total in 32, by 2.1 points in the mean, before anybody asks whether it passes as a house.
- **Why is not settled; `arrange` is the first suspect.** Counted once: in 8 of the 11 the same division had its rooms in other bays before a wall was slid, in 7 of them for a lower total at once, and in 2 it was no plan at all under the total. That much is `arrange` alone: it
  swaps two rooms at a time and keeps what the score likes, so another score takes another way and may end lower. More of the same doesn't mend it: eight passes instead of two lowered the best total in 9 of 100 homes and raised it in 2.
- **How much the walls add is open.** `improve` rolls its wall moves from the place a division has among the best twelve, not from the division. One that another score puts first instead of seventh gets other moves, with the same rooms in the same bays. So sliding the walls of
  all 160 under the total (counted once: a plan as good in 1 of the 11, a lower best total in 14 of 100 homes) did not try the moves the other search had made. It says that more divisions alone find little, not how much of the 11 is `arrange` and how much the roll. The
  comparison with the moves tied to the number of the division has not been made.
- **So first**: that comparison, to know the cause. Then `arrange` from more than one start or by more than one score, keeping the lowest total, and a sum for light that knows more: windows to two sides, how deep a room is behind its window, a bedroom to the morning sun. Not
  tried: the best of each type among those whose walls are slid, not the best twelve of all, so that more kinds of plan get that far. Each of these gives other houses for the same wishes, so it is a change of its own, with `bun scripts/plans.ts --grow --seeds 10` before and
  after: that is `growPlan` itself with its warnings, the best total of each search and a hash. Plain `bun scripts/plans.ts` grows the houses of styles another way and would not notice. None of it is done here.
- **Then the trial again**: with a search that finds its fits, an other plan is no longer the better one in disguise, and with more light to tell apart there may be two or three that differ, without a warning. Whether a person takes the second plan when it is there has not
  been asked.
