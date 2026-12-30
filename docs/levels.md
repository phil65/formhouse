# From a street down to a chair

Decided 2026-12-30, after Codex and Gemini had each looked at the code by themselves and come to the same: a place, its houses, their rooms and the furniture are
made by different algorithms, and that stays. What they have in common is **what one level tells the next**.

## What there is

| Level | Made by | Tells the next |
| --- | --- | --- |
| Place: ways, water, plots | `src/scenery/layouts`, `village.ts`, `city/`; all end in a `Plan` | the plot: size, edges, slope, how central (`StylePlot`) |
| House | a style, `styles/*.style.ts` | its shell: storeys, windows, doors |
| Rooms | `src/scenery/insides`, or the style itself (`suburb`) | walls, doors, windows, what a room is for |
| Furniture | `rooms/*.room.ts`, then `pieces/*.prop.ts` | |

The look, the seeds and `changes` by id go through all of them: `square-3: { changes: { living.sofa: … } }`. Insides grow only where somebody goes in (`growInsides`).

## What a building is for

Built first for `brownstone` and now for [shops and cafés in several styles](scenery.md#shops-and-cafes), in cities and villages.

**`use`: one word, decided once, by the place.**

1. **The place gives it to a plot.** Shops and taverns around the square, at corners and on the ways that many take, homes in the lanes, a landmark where a layout keeps a spot. A file can
   say it for a plot, a way or a block in `changes`, as it does with `look` and `wishes`.
2. **The style hears it**, as it hears wishes today (`hears`), and makes the front, the entrance and the sign for it. A style that doesn't hear it gets homes only.
3. **The insides hear it**: the room program of that name on the ground floor, what belongs behind it, homes above with a way up of their own.
4. **Climate goes the same way** once places have one: how steep the roofs are, how large the windows, shutters.

How it is built: `src/scenery/uses.ts` has the table (`USES`: the room, the one behind it, the least size, how often) and `usesAt`, which rolls for one plot. A plot gets a **list**, for a style may put a row of
houses on it. It comes to the style as `plot.use`; the style writes the word at the room behind each front, `Room.use`, and `insides/business.ts` makes its rooms. A `Room.use` is not a `from`: a room with that is furnished
at once, and a place is not to be. Neighbours differ because the rolls go around a circle in steps, not because one looks at the other.

## Rules

- **Downwards only.** A room never makes its house larger, and a house never moves a plot: ids would change, and one change would no longer leave the rest alone. Instead each use says how much room
  it needs at least, and the place gives it only to plots that have that. What doesn't fit is told.
- **No algorithm for all levels**, no solver from the city to the chair.
- **Chosen when it is written, not when it is drawn.** Nothing looks into the stock while something is made ([programs.md](programs.md)).
- **No place is furnished as a whole.** A house takes seconds, and one sees few from inside.
- Without `use` every file makes what it makes today.

## How much room a use needs

Measured on 2026-12-30 with twelve seeds a size, in clear metres (width along the street), with a door to the street and one at the back. **Least**: the main things are there with every seed.
**Usual**: it looks furnished with at least nine of twelve. What belongs behind it is a judgement, not measured.

| Room | Least | Usual | Behind it |
| --- | --- | --- | --- |
| `cafe` | 3 × 3 | 6.5 × 7 | kitchen, storage |
| `tavern` | 5 × 6 | 7 × 8 | kitchen, kegs |
| `shop` | 3 × 3 | 4 × 4.5 | stockroom or bakehouse |
| `barber` | 2.5 × 3 | 4.5 × 4.5 | linen store if needed |
| `laundry` | 2.5 × 3 | 4 × 4 | equipment store if needed |
| `pharmacy` | 2.5 × 3 | 4 × 4 | stockroom |
| `tailor` | 3 × 3.5 | 5 × 5 | cloth store if needed |
| `backroom` (stock) | 2 × 2.5 | 3 × 3 | yard |
| `backroom` (bakehouse) | 2.5 × 3 | 3 × 3.5 | yard |
| `backroom` (galley) | 2.5 × 2.5 | 4 × 4.5 | yard |
| `workshop` | 2.5 × 2.5 | 3.5 × 4 | a store, if there is room |
| `library` | 3 × 3 | 4 × 4.5 | a staff room, if there is room |
| `office` | 3 × 3.5 | 4 × 4 | a staff room, if there is room |
| `classroom` | 5 × 5 | 7 × 8 | a staff room for several |
| `gallery` | 3.5 × 3.5 | 3.5 × 4 | a store, if there is room |
| `gym` | 3 × 3 | 6.5 × 7 | changing room |
| `hotelroom` | 3 × 3.5 | 4 × 4.5 | bathroom |

The trades were tried with a street window, the back rooms without windows. At the usual size a barber has two chairs and a waiting bench, a laundry four machines and a folding table, a pharmacy two banks of drawers and a counter at least 2 m long, and a tailor a fitting booth and dress form. A usual bakehouse has two racks and a trolley, a galley a washing run and prep table, and a store three shelving units and two stacks of crates.

## Where it stands

The first goal was one street that is right all the way through: a café, a bakery, a bookshop and a tavern, each with its front, its sign and its rooms, and homes above. That holds since 2026-12-30,
with fifteen uses. Baths and kitchens are pieces a look can replace, and [weights](weights.md) say what is usual in a place.

Next, agreed with the owner on 2026-12-30:

1. **Landmarks at their sites**: done. [`landmark`](scenery.md#landmarks) names a style, and the site of the layout becomes a plot of its own (`Plot.site`), so changes, insides and keeping a house work there as
   everywhere. Which one suits a place is chosen when it is written: by the tags in the stock, or by `scripts/look.ts`. Still open: a lighthouse in a town of canals stands at the head of the canal, also where there is a sea.
2. **Floor plans with more life**: done. The three planners stay apart, for their problems differ: `insides` has a shell that is given, `growPlan` a free one, `suburb` plans in its sandbox. What they share is knowledge:
   the [kinds of rooms](../src/scenery/homes/kinds.ts) as data, and a [judge](../src/scenery/homes/judge.ts) that says of any finished house what is wrong with its plan. `suburb` keeps its own numbers, and a test compares them.
   Still open: rooms in the middle of deep blocks (`warehouse`, `downtown`) have no window, and the large attics are one empty room.

Smaller: taverns are a little bare, hanging signs are hard to read from straight ahead, the banks high up in a hill town are bare, large stockrooms are all alike.

## What was learnt

- **Walk there.** Counting stairs said all was well while nobody could get past them. `findWay` from each door to the last room upstairs, over many widths and seeds, found it in a minute.
- **A narrow way up** needs stairs that begin on the side of the door, and doors only at the landing.
- **Measure before one decides**: the table above says which use fits a plot, and a tavern of 3.7 m stayed empty behind its sign.

- **Two households, one shell**: what makes homes differ is what somebody wants, not chance in the walls. One shell had the same plan with every seed before, for the walls were divided before anybody asked for rooms.

## Not known yet

- How a shopkeeper gets up to the home over the shop from the back room: now every way up is a door of its own at the street.
- Whether making several rooms and keeping the best is better than one good one. That needs a score ([ideas.md](ideas.md)).
