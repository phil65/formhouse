# Surveyed buildings stand where they are

Built 2027-01-01 after reviews by Gemini 4 Neon and GPT-6.3 Astra.
See [drawing a free plot](layouts.md#free-plots) and [geographic imports](geo.md#where-the-buildings-stand).
The background is in #218, #213, #217, #215, #230 and the shells of `src/geo/shell.ts`.

## Before free plots

`buildGeoScenery` placed 513 of the 1289 buildings touching the 16 evaluation places (40 %). It rejected
381 on a street or square, 209 without a street beside them, 162 overlapping another plot, 11 that could
not be built, 8 on a railway and 5 beyond the edge.

The source ways left 1053 outlines (82 %) alone. Their edges extended under 140 buildings by less than a quarter
of the way's width and under another 52 by more. Centre lines crossed 44 outlines. After street preparation 37
outlines had centre lines through them. For 21 of these the only line was the `Square Link` the importer added.

A plot was a rectangular parcel with its front at a street. Requiring a clear rectangle, a street in reach
and separation from other parcels ruled out most buildings. Removing any one check left the others in the way.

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

- `free` requires a finished house with `inPlot`. The house gives the outline.
- `half` belongs to the coordinates of the house and stays what it is. Bounds for quick tests are worked out apart from it. Up to 200.
- No `way` on a free plot. Giving one is a fault. An address for display can come later, under another name.
- Free houses with a valid change always stand. They take none of the ordinary `houses` count. The importer
  asks for 0 ordinary houses. When a map exceeds `MOST_CHANGES` (300), it keeps the houses nearest the middle
  and reports the others.
- `changes: { id: 'none' }` takes the house away and its ground with it.
- The same rules apply to a house placed by hand in a drawing.

## The occupied ground

One function gives it for the checker, growing, drawing, walking and everything that keeps clear: `groundOf(plot, house)`, made from
`houseGroundFootprint`.

- The region is the union of ground rooms, outside walls and, for shells, the parts that stand on the ground. A part that hangs in the air is not in
  it. Separate pieces and courts stay open.
- It has the outer edges (the pieces of edge with nothing of the region beyond them) and convex pieces for cutting. No overlapping walls and caps inside.
- Checking and growing share the regions of a layout. They follow the house **after** any changes by hand
  that alter its shape, including moving or turning a shell. Freezing preserves the result.
- A house without usable ground is a fault. The importer reports the building.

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
| an ordinary plot with its garden, a site, any part of a bridge deck | error at the ordinary one, whatever the order in the file |
| sea, lake, river | error if somebody set both; made-up water gives way before (below) |
| edge of the ground | error |
| ids of things outside (`isThingId`) | error, as for ways |

Placement faults carry a `code`, the affected `id`, the `other` id for a conflict and a severity. Warnings let a place grow.

## Who reads a plot

Two helpers replace the tests spread over the readers: `isAtSquare(plot)` (no way, no site, not free), and the distance and overlap of a
point or box with the occupied ground, which is the rectangle for an ordinary plot.

| Reader | For a free plot |
| --- | --- |
| `layouts/network.ts` `walksFrom`, `inWalkingOrder`, `order.ts` | its own order, by distance from the middle, then id; it forces no way to be laid |
| `outside/gardens.ts`, `greens.ts`, `frontsOf`, door ramps | nothing of it |
| `outside/around.ts`, `site.ts`, `things.ts`, parked cars, `trees.ts`, `planting.ts`, `land.ts`, `meadow.ts`, `lawn.ts` | keep clear of the ground. The ground also covers shells with no walls or rooms |
| lamps and avenue trees of a way, its width as drawn (`things.ts` `lastHouse`, `streets.ts` `pathsOf`) | a way with a width or kind from the file keeps both, houses at it or not |
| `plots.ts` `factsOf`, `plotAt`, `bends.ts` | the ground, not the rectangle; `plotAt`: inside first, then the nearest |
| `topology.ts`, `describe.ts`, `measure.ts` | counted as a house by itself, in no street's row and not at the square |
| `check.ts` things and trees against plots | the ground |
| `freeze.ts`, `freezeLayout` | keep the word |
| `build/scenery/index.ts` | the key of the land has the regions and heights |
| `demo/walk.ts` | starts at a clear spot, stops at the ground also on flat land |

## The importer

- The importer no longer calls `attachPlotToStreet`, insets the plot, adds a front yard, trims an entrance path
  or retries without rails.
- A missing square goes beside a way, preferably clear of buildings, so that it needs no `Square Link`.
  Otherwise the importer chooses the spot with the fewest conflicts. Only a map without a usable way gets
  a made-up street, clear of buildings as far as possible.
- **Open places with buildings on them stay.** Their paving is cut out like the rest.
- For **made-up water** (`sea`, `river`, `lake`), `basinOf` rejects candidates that would cover a free house
  or put a bridge through it. If none fits, the importer leaves it out with
  `water: 'none'` and a warning.
- A high road rules out a canal only at the crossing itself. A canal still needs simple banks clear of open places and room
  for a straight bridge with dry landings. An invalid crossing can cost the side paths that end in the water if every other way stays
  connected. Otherwise it costs the canal. The importer warns with the ids. A house on a surviving bridge deck is reported as unplaced.
- On flattened ways buildings with a `ground` of their own keep it relative to each other within the height limits. The importer reports this.
- The loop that repairs reads codes and ids, looks again after each change, and returns what is left.
- A conflict with a building never changes a way's width.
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

## Acceptance criteria

1. At least 95 % of all 1289 buildings grow as themselves at their source positions, without stand-ins. At every place at least 95 % of the buildings
   that could be converted and have their ground inside the square must stand. Count by source id after growing. A building touches when its outline
   meets the square. List conversion failures and buildings over the edge with their reasons for each place.
2. The same with relief: once flat, once on a made-up slope that is really there after import.
3. No fewer ways, canals, open places and trees than before.
4. Sceneries without `free` unchanged: villages, cities, drawn and graded layouts compared with main.
5. No drawn face of land, road, paving or quay inside a region between floor and 2.5 m above it, measured at all 16 places. No gap between masonry and land.
6. Import, grow, draw, triangles and memory for Amsterdam and Tokyo before and after. More than in proportion to the houses: stop and look.
7. Pictures of Cologne, Rothenburg, Tokyo, Venice and Hallstatt.

## Measurements

The cached 16 places grew 1275 of 1289 source buildings (98.9 %) on both runs. Every eligible building stood at every
place. Eleven failed the unchanged conversion limits and three extended beyond the edge. The evaluation records
each source id and reason. One source inside the cathedral counts with its host. The old importer grew 513 on
flat land and 549 on the slope. All 16 graded imports kept varying way levels.

| Across the 16 places | Flat before → after | Sloped before → after |
| --- | ---: | ---: |
| Ways including synthetic ones | 374 → 400 | 374 → 410 |
| Canals | 9 → 12 | 6 → 8 |
| Open places | 85 → 86 | 85 → 86 |
| Trees after growth | 1429 → 1627 | 1469 → 1654 |
| Of those, explicit map trees | 268 → 251 | 268 → 251 |

The totals hide local losses. In flat Hallstatt some paths end in a canal without room for a bridge.
San Francisco kept ten ways but its measured drivable length fell from 94 % to 86 % of the source length.
The old count included 58.1 m of invented link and the 47.2 m of Southard Place it connected. The new
square anchors two footpaths instead.

In Munich-Bogenhausen 31 formerly accepted tree points conflict with the ground of the new houses.
One tree in Tübingen also conflicts with a building. One in San Francisco is too close to a way.
More trees fit in Cologne-Südstadt and Barcelona.

A separate check intersected 917060 flat and 939616 graded surface triangles with the occupied ground from the floor
up to 2.5 m above it, allowing 0.025 mm inward for rounding. None entered. Both ends of every exposed edge had
masonry from plot height to below the lowest land or canal bed. The five comparisons without free plots
(village, city, drawing, canal, graded drawing) matched `a6918fe` in grown data and vertex and index arrays.

On this machine, median times in three alternating flat runs were as follows. Drawing measures building
the three.js scene. Peak resident memory was measured separately in fresh processes.

| Place | Import (ms) | Grow (ms) | Draw (ms) | Triangles | Peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Amsterdam | 1003 → 1139 | 716 → 1233 | 2146 → 3188 | 370206 → 352123 | 478 → 497 |
| Tokyo-Yanaka | 398 → 621 | 135 → 433 | 448 → 1535 | 181067 → 248877 | 298 → 367 |

Machine load varied. In both places the combined time grew less than the number of houses, though growth
alone scaled worse in both, as did drawing in Tokyo. Profiles showed the cost of constructing the regions,
checking pairs of houses and cutting the ground. Adjacent pieces are joined where their union is convex.
The cutter looks up nearby pieces in a grid.

The cuts remove paving through a house. They cannot open a blocked lane. Uphill walls can meet high ground
and downhill doors can stand well above it. For free houses under several roofs without a `building` or custom materials,
the light street view draws flat panes and doors on solid exterior walls, clipped under the roofs.
They look flat even up close. The finished house keeps its openings. The demo frames the roofs and spires at their actual heights.
