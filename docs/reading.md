# Papers, and what could be taken from them

A pool of ideas (owner, 2026-12-30), not decided and not promised. Each entry says what the work does, what it could be good for here, what is hard about it, and the smallest test that would tell. How far it was read stands there, too: check a
detail before relying on it. Ideas without a paper of their own are in [generators.md](generators.md) and [ideas.md](ideas.md).

| What | Idea to take | State |
| --- | --- | --- |
| [Rooms first, the hallway last](#rooms-first-the-hallway-last) | hallways with a bend, as one more type of plan | idea |
| [Which rooms touch comes first](#which-rooms-touch-comes-first) | patterns of rooms that no cutting gives; neighbours from a sentence | measured: `near` holds on one storey, not over two |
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

So the cuts are not what fails. All 40 of the fourth row, and 83 of the 85 below, were lost before anything was drawn: `levelsOf` in `wishes.ts` had put the two rooms on different storeys. It listens to `near` only for rooms like a study or a store, not for bedrooms, baths and
the kitchen. **That is worth more than any of these algorithms**: let `near` have a say there, or tell that the two are on different storeys and not "try another seed", which can't help. Some of these wishes no sensible house would fulfil, such as a bedroom beside the kitchen upstairs.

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
