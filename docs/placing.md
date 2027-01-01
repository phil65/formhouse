# Surveyed buildings stand where they are

Design, 2027-01-01, second version after reviews by Gemini 4 Neon and GPT-6.3 Astra. Not built yet. Background: #218 with its two comments,
#213, #217, #215; #230 (slopes) and the shells of `src/geo/shell.ts` come before this.

## The problem

`buildGeoScenery` places 513 of the 1289 buildings that touch the 16 evaluation places (40 %). It says: 381 on a street or square, 209 no
street beside it, 162 overlaps another, 11 could not be built, 8 on a railway, 5 beyond the edge.

The map itself has few conflicts. Of 1289 outlines, the source's ways leave 1053 (82 %) alone, 140 have an edge under them by less than a quarter of
the way's width, 52 more than that, 44 a centre line through them. After our own preparation of the ways 37 have a centre line through them,
**21 of these only that of the `Square Link` we add ourselves**.

We lose buildings because a `Plot` is a parcel of a made-up town: a rectangle, free of everything, with its front at a street. The three
gates are serial, so loosening one moves the loss to the next. With all three open 1275 buildings (98.9 %) have their ground inside the place.

## The decision

1. **A plot can be `free`.** Its finished house stands where the plot says, belongs to no street and takes the ground it covers.
2. **The house owns that ground.** Land, roads, paving and quays are cut out along its outline. Nothing is dug, raised, moved or narrowed for it.
3. **What was surveyed stays, what we made up gives way, what contradicts itself is reported.** No check moves, shrinks or drops a building.

```yaml
layout:
  plots:
    - { id: bldg-dom, at: [9.15, -6.31], rotation: 72.4, half: [72.8, 43.1], height: 7.07, free: true }
changes:
  bldg-dom: { name: Kölner Dom, inPlot: true, house: { ... } }
```

- `free` needs a finished house with `inPlot`; else it is a fault. The outline is not written down a second time.
- `half` belongs to the coordinates of the house and stays what it is. Bounds for quick tests are worked out apart from it. Up to 200.
- No `way` on a free plot: a fault in the first version. An address for display can come later, under another name.
- Free houses always stand. They don't count in `houses` and take none from the ordinary ones, as landmarks do. The importer asks for 0 ordinary
  houses. Limit: `MOST_CHANGES` (300) for all changes; if a map has more, those nearest to the middle, the others are reported.
- `changes: { id: 'none' }` takes the house away and its ground with it.
- Also for a house set by hand in a drawn layout.

## The occupied ground

One function gives it for the checker, growing, drawing, walking and everything that keeps clear: `groundOf(plot, house)`, made from
`houseGroundFootprint`.

- The region is the union of ground rooms, outside walls and, for shells, the parts that stand on the ground. A part that hangs in the air is not in
  it. Separate pieces and courts stay open.
- It has the outer edges (the pieces of edge with nothing of the region beyond them) and convex pieces for cutting. No overlapping walls and caps inside.
- It is read from the house **after** the changes by hand that alter its shape, once, before checking and growing. A turned or moved shell so
  has the right ground at once, and freezing changes nothing.
- No usable ground: a fault; the importer reports the building.

### Cutting instead of digging

For a free plot `levelled` and `terraced` leave the grid alone: no apron, no cut of 2.8 m, no trench, no argument between row houses at
different heights. Instead `subtract` (`src/house/clipping.ts`) takes its convex pieces out of the triangles of

- the land and what grows on it (patches, lawn, blades),
- ways with their sides and stairs, paving of squares and open places, paths,
- quay paving, coping and bank walls of canals.

Triangles are cut at the edge, never left out whole. Without free plots this code isn't reached.

The outer edges get masonry from the plot's height down to below the lowest thing beside them: the land as it is drawn (ways sink it by
0.3 m) or the bed of a canal. Where the land is higher, the house's wall stands in it, and that is right.

`heightAt`, `standAt`, `landAt`: inside the region the plot's height, for the smallest region if two overlap; outside what is there. This comes
first, before squares, bridges and ways, on graded and ungraded land.

A building's height is its own `ground`, else the mean of the relief under its outline (#230). It is not put onto the paving of a square: its
plinth is above that on level ground.

## What is checked

| Against | Free plot |
| --- | --- |
| street in reach, edge of a way, open place, canal or rail | nothing |
| centre line of a way, rail or canal through the region | warning with both ids |
| another free plot | warning when they go into each other by more than 0.5 m, measured as depth |
| an ordinary plot with its garden, a site, a landing of a bridge | error at the ordinary one, whatever the order in the file |
| sea, lake, river | error if somebody set both; made-up water gives way before (below) |
| edge of the ground | error |
| ids of things outside (`isThingId`) | error, as for ways |

`placedFaults` makes every fault fatal today. Faults get a `code`, `id`, `other` and a severity; warnings let a place grow.

## Who reads a plot

Two helpers replace the tests spread over the readers: `isAtSquare(plot)` (no way, no site, not free), and the distance and overlap of a
point or box with the occupied ground, which is the rectangle for an ordinary plot.

| Reader | For a free plot |
| --- | --- |
| `layouts/network.ts` `walksFrom`, `inWalkingOrder`, `order.ts` | its own order, by distance from the middle, then id; it forces no way to be laid |
| `outside/gardens.ts`, `greens.ts`, `frontsOf`, door ramps | nothing of it |
| `outside/around.ts`, `site.ts`, `things.ts`, parked cars, `trees.ts`, `planting.ts`, `land.ts`, `meadow.ts`, `lawn.ts` | keep clear of the ground. A shell has no walls or rooms: today lamps and grass would stand in the cathedral |
| lamps and avenue trees of a way, its width as drawn (`things.ts` `lastHouse`, `streets.ts` `pathsOf`) | a way with a width or kind from the file keeps both, houses at it or not |
| `plots.ts` `factsOf`, `plotAt`, `bends.ts` | the ground, not the rectangle; `plotAt`: inside first, then the nearest |
| `topology.ts`, `describe.ts`, `measure.ts` | counted as a house by itself, in no street's row and not at the square |
| `check.ts` things and trees against plots | the ground |
| `freeze.ts`, `freezeLayout` | keep the word |
| `build/scenery/index.ts` | the key of the land has the regions and heights |
| `demo/walk.ts` | starts at a clear spot, stops at the ground also on flat land |

## The importer

- `attachPlotToStreet` and what serves only it go: insets, front yards, trimmed entrance paths, tests without rails.
- **The square a map hasn't got** is put at a way, on a spot clear of buildings, so that it needs no `Square Link`. If there is none, the spot with
  the least of them. Made-up streets through the place only when there is no way at all, clear of buildings as far as possible.
- **Open places with buildings on them stay.** Their paving is cut out like the rest.
- **Made-up water** (`sea`, `river`, `lake` words) knows the free ground before it chooses its place (`basinOf`, `core`). If it finds none it is left out with
  `water: 'none'` and a warning.
- A canal is dropped only if a road at the crossing itself is too high, and that is reported.
- Flattened ways: buildings with a `ground` of their own keep it relative to each other, and it is reported.
- The loop that repairs reads codes and ids, looks again after each change, and returns what is left.
- Widths stay as they are, guessed or not.
- Every source building has one outcome: placed, absorbed into another (shells), or not placed with its reason. `GeoImportResult.buildings` has them;
  the stats and the warning are made from it. Ids are given out before sorting and leaving out.

## What stays as it is

- Every scenery without `free` grows byte for byte as before and is drawn with the same triangles.
- `House`. #218 measured under 1 % of the loss there.
- Not in this version: narrower ways, addresses, passages through houses, ramps to doors, overhead wires in station halls, terrain as a grid, explicit
  water (#215).

## Other ways that were weighed

- **A list `layout.buildings`**: every reader goes by plot ids and would have to read two lists. Worth another look with more than 300 buildings, or for ones
  that are loaded while walking.
- **A mode for the whole scenery**: coarser than needed; a surveyed street with a style's garden house behind it should be possible.
- **The house covers the road** (first version of this design): right on flat land only. On a mild slope roads came up through the floors of 114
  buildings; in Hallstatt by 69 cm.
- **Digging the land for each house** (as for ordinary plots): trenches uphill, and neighbours of unequal height spoil each other's ground.
- **Narrowing ways**: one width for a whole street makes it as thin as its tightest spot.

## When it is done

1. At least 95 % of all 1289 buildings grow as themselves at their source positions, without stand-ins. At every place at least 95 % of the buildings
   that could be converted and have their ground inside the square must stand. Count by source id after growing. A building touches when its outline
   meets the square. List conversion failures and buildings over the edge with their reasons for each place.
2. The same with relief: once flat, once on a made-up slope that is really there after import.
3. No fewer ways, canals, open places and trees than before.
4. Sceneries without `free` unchanged: villages, cities, drawn and graded layouts compared with main.
5. No drawn face of land, road, paving or quay inside a region between floor and 2.5 m above it, measured at all 16 places. No gap between masonry and land.
6. Import, grow, draw, triangles and memory for Amsterdam and Tokyo before and after. More than in proportion to the houses: stop and look.
7. Pictures of Cologne, Rothenburg, Tokyo, Venice and Hallstatt.

## Steps, one commit each

1. Faults with codes and severities; one outcome for each building; the evaluation counts as above. What is placed doesn't change.
2. `free` in the format, its checks, the occupied ground and its edges, changes by hand before it. Small hand-drawn places: mixed plots in both orders,
   a court, a shell, unequal neighbours, freezing and back.
3. The ground: cutting, masonry, heights, walking. Hand-drawn places: a sloping road through a lower room, a corner at a canal, a square, row houses
   on a hill. Pictures of each. **Then a look from outside before going on**: if cutting doesn't hold, the design is wrong here.
4. The other readers.
5. The importer; what it doesn't need any more goes; evaluation, pictures, costs, milestone.
6. `docs/geo.md`, `docs/layouts.md`; this page says what was built.
