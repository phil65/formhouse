# Surveyed buildings stand where they are

Design, 2027-01-01. Not built yet. Background: #218 with its two comments, #213, #217, #215; #230 (slopes) and the shells of
`src/geo/shell.ts` are done before this.

## The problem

`buildGeoScenery` places 513 of the 1289 buildings that touch the 16 evaluation places (40 %). Why the others are missing:

| Reason the importer gives | Buildings |
| --- | ---: |
| on a street or square | 381 |
| no street beside it | 209 |
| overlaps another | 162 |
| could not be built | 11 |
| on a railway | 8 |
| beyond the edge | 5 |

Measured against the outlines and ways of the source instead of our rectangles, overhangs and margins:

| A way ... | Buildings | |
| --- | ---: | ---: |
| does not touch the outline | 1094 | 85 % |
| has its edge under it, by less than a quarter of its width | 122 | 9 % |
| has more than that under it | 32 | 2 % |
| runs through it with its centre line (33 roads, 8 paths) | 41 | 3 % |

Where edges lie under a building it is 0.45 m in the median, 1.3 m at the 90th percentile. Widths mostly come from a table by class.

So the map has few conflicts. We lose buildings because a `Plot` is a parcel of a made-up town: a rectangle, free of everything,
with its front at a street. A style needs that to put a house somewhere. A surveyed house has its place already. The three gates are
serial: loosening one alone moves the loss to the next (#218, third comment: narrower ways alone 513 -> 569).

## The decision

**A plot can be `free`**: its house stands where the plot says, belongs to no street, and takes the ground its outline covers.

```yaml
layout:
  plots:
    - { id: bldg-dom, at: [9.15, -6.31], rotation: 72.4, half: [72.8, 43.1], height: 7.07, free: true }
changes:
  bldg-dom: { name: Kölner Dom, inPlot: true, house: { ... } }
```

- One word in the file. The outline is not written down a second time: it follows from the house, by `houseGroundFootprint` as
  since #230 (shells included). `free` without a finished house with `inPlot` is a fault.
- `half` stays the rectangle around the house, for sorting and quick tests only.
- `way` may be there as an address (the nearest street). Nothing is checked against it. Without `way`, an ordinary plot is at the
  square; a free one is not.
- Not only for maps: a house set by hand in a drawn layout may be `free`, too.

**What was surveyed stays, what was guessed gives way, what contradicts itself is reported.** A building is never moved, shrunk or
dropped by a check.

### What a free plot is checked against

| Against | Ordinary plot | Free plot |
| --- | --- | --- |
| street or square in reach | error | nothing |
| edge of a way, square, open place, canal | error | nothing, the house covers it |
| centre line of a way, rail or canal through the outline | error | warning that names both |
| another free plot | error | nothing if they touch or overlap by up to 0.5 m, else a warning |
| an ordinary plot | error | error at the ordinary one: it is the one that can move |
| water of the place, edge of the ground | error | error, as it stands in nothing |

### The ground

`Grown.footprints` has every free plot, on flat and on graded land. What follows the outline there since #230 (`terraced`, `terraceAt`,
the masonry, the walker) is used for all of them, and `levelled` gets the same branch for ungraded land with a height.

- The masonry under the outline is drawn wherever the land beside it is lower than the plot, not only on graded ways. It is the
  foundation on a slope and the quay wall at a canal.
- A way keeps its height up to the wall. Where its edge lies under the house nothing is cut or raised for the other.
- A house that stands in the main on an open place takes the height of its paving.

### Who reads a plot's street or rectangle

| Reader | For a free plot |
| --- | --- |
| `layouts/check.ts`, `layouts/plots.ts` (`plotClearance`) | the table above, in one place |
| `outside/gardens.ts`, `greens.ts` | no garden, no front green |
| `outside/streets.ts` (`frontsOf`), `things.ts` | no paved front, only the ramp to the door of #230 if a street is in reach; its street does not count it in |
| lamps, signs, parked cars, trees, `land.ts` | keep clear of the outline, not of the rectangle; a lamp that would be in a wall is left out |
| `topology.ts`, `describe.ts`, `measure.ts` | not "at the square"; named with its address when it has one |
| `order.ts`, `water/canals.ts`, `village.ts`, `city/park.ts` | as now, by its middle |
| `freeze.ts`, `freezeLayout` | keep the word |

`used.filter((p) => !p.way)` means "at the square" today: every such place gets one helper.

### The importer

- `attachPlotToStreet` goes, with its insets, made-up front yards and the second test without rails. A building gets its rectangle, its
  height, `free`, and the nearest way in reach as `way`.
- Widths: one from a `width` or `lanes` tag stays. A guessed one is narrowed only where more than a quarter of it would lie under
  buildings, down to 60 % at the least; the rest is covered.
- The loop that repairs a place by dropping things reads fault **codes and ids**, not English text, and never drops a building. Problems that
  are left are returned.
- `GeoImportResult` gets `unplaced: { id, name?, reason }[]`, the warning is made from it, the evaluation counts it.
- The limit is `MOST_CHANGES` (300) instead of 200: Tokyo has 222 buildings. Nearest to the middle first if there are more.
- The made-up square where a map has none stays for now, on land where no building is.

## What stays as it is

- Every scenery without `free` grows byte for byte as before. Styles, towns, villages and their checks know nothing of it.
- `House`: no change. #218 measured under 1 % of the loss there. Roofs over any outline and several volumes are their own question.
- Terrain as a grid, explicit water (#215), bridges and tunnels: after this.

## Other ways that were weighed

- **A list `layout.buildings` beside the plots**: cleaner to read, but growing, drawing, walking, freezing and changing by hand all go by plot ids.
  Each would have to read two lists, or the second be copied into the first.
- **An explicit layout as a mode of the whole scenery**: coarser than needed. One may want a surveyed street and a garden house of a style behind it.
- **Outlines for all plots** (#213): helps the 13 % that overlap, and they meet the street gate next.
- **Narrowing ways until all is clear**: a single width per way makes a long street as thin as its tightest spot.

## When it is done

1. 90 % or more of the 1289 buildings placed, 95 % or more of those that lie wholly inside, no errors, no building moved.
2. The same with relief on: the evaluation runs once flat and once with a made-up slope.
3. Sceneries without `free` are unchanged: the fixtures of villages, cities, drawn and graded layouts compared with main.
4. Time to import, grow and draw Amsterdam (124 houses now, 197 then) and Tokyo (79, 222) is written down before and after. Now: import 2.5 s and
   1.3 s, grow 3.4 s and 0.4 s. More than in proportion to the houses is a reason to stop and look.
5. Pictures of Cologne, Rothenburg, Tokyo, Venice and Hallstatt: no lamp in a wall, no road on a floor, no gap under a house.

## Steps, one commit each

1. Fault codes and `unplaced` as data, `bun scripts/geo-eval.ts` counts them. No change of what is placed.
2. `free` in the format, the checker, growing and the ground, with tests by hand-drawn places. No importer yet.
3. The readers of the table above.
4. The importer; remove what is not needed any more; new milestone in `demo/eval-history.json`.
5. `docs/geo.md`, `docs/layouts.md`; this page says what was built.

## Open

- Is 0.5 m the right bound for an overlap that nobody hears of?
- Should a house over a road's centre line leave a passage open (`tunnel=building_passage` says so in OSM)? Here: a warning only.
- Station halls over tracks: building and tracks both stay.
