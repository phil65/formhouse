# Streets from house front to house front

Design, 2027-01-02. Before it: opinions of GPT-6.3 Astra and Gemini 4 Neon, asked without a proposal, and a trial
(branch `trial/streets`, `src/build/scenery/trial.ts`) whose pictures decided it. Reviewed against the code by Gemini 4 Neon
(15 findings, settled below). See [street drawings](layouts.md) and [geographic imports](geo.md).

## Before the change

A way used to be a line with one width, drawn as one strip of one material, with meadow beside it. From house front to house
front there are 20.3 m in the median in Cologne's Südstadt, of which 5.5 m were drawn. The figures were 15.5 and 3.2 in SoHo, 8.1 and 4.5 in
Rothenburg. The rest was grass. Of 311 streets for cars at the 16 places OSM knows the surface of 82 % and the pavements
of 41 %. The old import read neither.

## The decision

1. **The centre line stays the address of a street**, and `wide` stays the road between the kerbs. Plots, lamps, signs, cars
   and bridges go by it and are right as they are.
2. **A way says what lies beside its road**: `walk`, `surface`, `kerb`. Nothing else is written in a file.
3. **The areas are worked out once, in growing** (`Grown.paving`), and drawing, walking, grass and trees all read them.
4. **Roads first, pavements get what is left.** Where roads meet, only the rounded corners need extra pieces.
5. **What no source says is guessed from the house fronts**, in a step from `GeoScene` to `GeoScene`, and marked.
6. A file without the new fields gives the same place as before, to the last number.

```yaml
ways:
  - { name: Merowingerstraße, line: [[-120, 0], [0, 4], [120, 0]], is: street, wide: 6, surface: asphalt, walk: fronts }
  - { name: Mill Lane, line: [[0, 4], [10, 90]], wide: 4, walk: [1.5, 2.5] }
  - { name: Schmiedgasse, line: [[0, 4], [-30, -80]], wide: 4, walk: fronts, kerb: 0 }
```

| Field | Means |
| --- | --- |
| `walk` | Pavement beside the road in metres (0 to 250), `fronts` (paved as far as the houses), or `[left, right]` of these. 0 or left out: none. Left and right as one walks along `line`. |
| `surface` | Of the road: `asphalt`, `concrete`, `sett`, `paving`, `gravel`, `sand`, `earth`, or any surface of the materials. Left out: as today. |
| `kerb` | How much higher the pavement is, 0 to 0.2 m. 0.12 when left out. With 0 road and pavement are one surface, with the road's. |

`walk` and `kerb` on a `footpath` or `stairs` are faults, and so is `kerb` without `walk`. A written `walk: 0` counts, so it may have a `kerb`. `surface` is allowed on all but `stairs`.

The words for surfaces are turned into materials by the kind of ground, in `kinds.ts` beside `city`: `asphalt` is its `city.way`, `paving` its
`square`, and in snow all of them are as half covered as those. A tint on a word such as `sett:#888` goes on the material it names.
Raised pavements have `square`, kerbstones a light concrete of the same table.

A width in metres ends at the first wall, road, open place, site, water, quay or railway in its way.
A narrow obstacle between stations also takes away the strip behind it. A returning arm of the same way
can stop a pavement just as another road can.

### `fronts`

At stations every 2.5 m along `line`, to each side, a ray goes from the centre line, at most 16 m far, to the first wall of a house: of
**all** houses, free or not, the edges of `groundOf(plot, house)`.

1. Where a wall is met, the pavement goes 0.4 m into it, so that no sliver is left at slanted fronts. The house takes that away again.
2. Where none is met, a gap in a row takes the median of the four stations before and after, when at least three of these meet one; else 2 m.
3. Then it is clamped by what is in the way, which is never taken for a wall: the road of another way, an `open`, a `site`, water (a canal with
   `QUAY.wide`), a track at the height of the land (half its gauge and 1 m; not viaducts, 4 m and more above it).

A short or recessed wall can fall between stations. For `fronts` the visible stretches of wall are also projected
back to the kerb. Where two edges cross, the nearer one can change there too. The heights follow the same
stations as the road. Only the ground the first pass missed can take that paving.

## The areas

`src/scenery/paving.ts`, called in `grownFrom` after the ground and before the trees, only when a way has one of the fields. It gets the houses, too.

```ts
interface Paved {
  way: string
  is: 'road' | 'walk'
  flush?: true
  surface: Surface
  /** Convex, counter-clockwise, disjoint from all others. */
  outline: P2[]
  /** Its height at [x, y]: z = a + b·x + c·y. */
  plane: [number, number, number]
}
/** From `a` to `b` with the pavement on its left: the heights of road and pavement at both ends. */
interface Kerb { a: P2; b: P2; road: [number, number]; walk: [number, number]; surface: Surface }
interface Paving {
  pieces: Paved[]
  kerbs: Kerb[]
  /** Exposed edges and steps, with heights at the two ends of each side. */
  edges: { a: P2; b: P2; left: P2; right?: P2; square?: true }[]
  /** Indices into pieces, by 8 m cell. */
  cells: Record<number, number[]>
}
```

- **Every** street, lane and alley is in it once one way has a field, also those without one: else two ways of drawing meet at junctions.
  Footpaths, stairs and what `pathsOf` narrows to a path keep their strips. The strips end where paving begins and
  resume on the other side. A lane with `walk` or `kerb` stays a road. On level ground, where two path surfaces meet, the first one keeps the crossing.
- A station is level across, at the height of the way there. Between two stations each strip is **two triangles with the heights of their
  corners**: in a bend on a slope the strips then meet without a tear. Each triangle has its plane, and what is cut from it keeps it.
  Where one plane fits, the two halves can stay together. At a turn over 120° each arm ends at right angles to
  its own line. A fan closes the outside of the bend.
- Order: roads, `wide` only (streets, lanes, alleys; wider before narrower; then by id), then pavements in the same order, also those with
  `kerb: 0`: these have the surface and the height of their road, but never go across the pavement or the road of another way. Each new piece loses what
  earlier ones cover (`subtractEach`, by cells of 8 m as in the trial's `Taken`; slivers under 0.001 m² go).
- All of it loses houses, sites, squares and yards (they lie over the ways today, too), water and quays (`QUAY.wide`), decks and jetties; where a way is
  on a bridge (`overBridge`) nothing is laid. A road goes through a green and the green is cut away beneath it.
  Pavements lose greens and tracks of trains. Trams run in the paving: it is not cut for them.
- Beyond the edge of the place a way goes on as `drawnLine` does, in one piece: the road, and its pavement, `fronts` as 2 m.
- **Corners**: between two neighbouring arms of a junction whose kerbs meet at less than 160°, when at least one of them has a pavement on that
  side, the road gets the piece between the corner and an arc that touches both kerbs. Radius 4 m between streets, 1.5 m when one arm is a lane or an alley;
  less, until it fits, when the arc would begin more than 6 m from the corner, beyond the next junction or bend, or in a house. From the
  corner it is a fan of triangles in the plane and the surface of the arm that is laid first, laid as road before the pavements.
  Where two arms leave in the same direction the wider one decides the corner.
- **Islands**: land under 60 m² that is enclosed by paving, squares and houses, with more than half of its edge at paving or a square, is paved
  as pavement, in the plane and with the surface of the pavement that borders on it longest. With no such pavement, a square gives its paving,
  or a road gives its slope and kerb height. Courts with at least half their edge at houses stay, as do named greens.
- **Kerbs** run where a raised pavement meets a lower road or flush pavement. At a square only the difference
  in height is closed along its outline, without a kerbstone.
- It is worked out, never written: `freezeLayout` keeps `walk`, `surface` and `kerb` of the ways. `sceneryDigest`, `sceneryTopology` and
  `describeScenery` say them for the ways that have them, and nothing new for other files. Same numbers in every runtime (`reach`, no `Math.hypot`).

## Drawing

In `landSteps`: with `paving` the strips of roads, lanes and alleys are left out (`rowsOf`, `raisedWay`), and the pieces are drawn with one mesh per
surface, textures by world coordinates so that no seam shows. Kerbs get a face and a stone up to 16 cm wide, raised 3 mm, on the raised pavement only.

**What lies on the ground is cut out below the paving**, with the same cutter as below houses (`cutSurfaces`): the land, its patches, the `fronts` of
houses (in `gardensAndFields` and `terraces`) and creeping edges. A pavement ten metres wide is level across and the land is not, so it would show
through. Along the outer edges, but not at houses, a strip of masonry goes from the lower to the higher of paving and land, split where they
cross, and faces the lower side. Grass and patches keep off: `bareOf`, `coverOf`, and `hemsOf` leaves out the ways in `paving`.

`paving` belongs to the key of the kept land in `scenerySteps`: a house that changes moves the edge of a pavement.

## Walking and standing

`standAt` asks in this order: house, bridge, quay, square, **paving (the plane of the piece there)**, then as today. A point is found by cells,
not by going through all pieces. What calls `standAt` passes `paving` on, `Site` too: lamps, hydrants and stops then stand on the pavement.
Trees on paving stand at `standAt`, not at `heightAt` (`build/scenery/trees.ts`, `growth.ts`).

`layout.isPaved` stays as it is: squares and blocks, where some things **have** to be. Beside it there is `pavingAt(paving, p)`. No tree of a
grove, no garden, field or hedge comes on paving, and no car on a pavement. Avenues and lamps along a way stand where they do today, which is on the pavement.

Plots that line a way begin behind a pavement given in metres: `wide / 2 + walk + setback`. All that keeps plots off a road counts that
side's metres in, by one function (`plotsBeside`, `toCorner`, `clearOf`, `clearFootprintOf`, the fault `plot-front`). `fronts` counts as 0 there.

## The import

- `GeoWay` gets `surface`, `walk`, `kerb`, `guessed?: true` and `measured?: true` (its width comes from a `width` tag). In `GeoWay` a side
  of `walk` can also be `true`: there is one, nobody says how wide. `parseOverpass` reads `surface`, `sidewalk`, `sidewalk:left|right|both` and their
  `:width`. `left` says that there is none on the right; `separate` is `true`. The ways of their own (`footway=sidewalk`) stay left out.
- **Turning a way around** swaps left and right: one function does it with `line`, `levels` and `walk`, in `chainWays`, `prepareWays`,
  `reanchorWays` and `toShore` (`water/crossings.ts`).
- **Chaining** joins ways whose surfaces are the same or open and whose sides are equal, open or `true`; the named value wins. Between `true` and `0` the longer stretch decides: 20 m with a pavement on the right only
  must not take the left one from the 340 m after it. If a place has more than 80
  ways after that, it chains once more by today's rules, and the longer way's values win. Where a change of surface
  leaves a short link to a way of the same kind and name, it can be as short as 1 m.
- **The guess comes after chaining and after footpaths of car-free towns became alleys**, on the joined lines
  inside the place, before simplifying them, with the houses at hand.
  `guessStreets(scene)` in `src/geo/streets.ts` is the same as a step of its own. A measured pavement keeps its width even on a narrow lane. The guess fills each side that is open or `true`:
  1. front to front less than 9 m in the median and not a `street`: `fronts` on both sides with `kerb: 0`, also where the source says `no`:
     there is no pavement because all of it is one;
  2. the source says `no`, or it is an open side of an alley, and houses stand within 3 m of the kerb along at least half of that side: `fronts`, with
     `kerb: 0` where the other side has no pavement either. At the 16 places a side with `no` had its walls either that close (old towns, 0.3 to 2.7 m) or
     more than 5 m away (suburbs, avenues), and only there it is a lawn;
  3. houses within 8 m of the kerb along at least half of that side: `fronts`. Stretches without a house on either side don't count: there the loaded map ends. Where that side has a shop for each 50 m, houses up to 16 m from the middle of
     the road count, as far as `fronts` looks: nobody walks over a lawn to 22 shops (Merowingerstraße in Cologne, 8.1 m);
  4. `true`: 2 m. Open: 2 m for a street with houses within 30 m, else none. An alley only gets the first two rules.
- **Width**, in the same step: lanes count only what drives. Without `measured` widen a narrow road towards 5.5 m for a street, 4.5 m for a lane
  or 3 m for an alley, leaving 1 m before the median front on each side. Keep any greater width already given.
  Greene Street has one lane, 3.2 m, and is 5.5 m then.
- **Surface**: a street without one is `asphalt`, the others stay as today.
- Overture: nothing new is read in this step (its `road_surface` comes by stretches of a segment). The guess works for it, too.

## Checked by

1. Five layouts, the cities and all examples without the fields: `grown` and the built triangles identical to `main`.
2. At the 16 places, flat and with their heights: no two pieces overlap by more than 0.01 m²; no piece in water or in a house,
   no pavement on a green, no green over a road after cutting and no land drawn over paving.
   `standAt` and the drawn surface differ by at most 2 cm at 2,000 points each.
3. Between kerb and front, where `fronts` is set: at least 97 % paved. No island under 60 m² meeting the rule above.
4. On a slope of 10 %, in a bend of 45° with 8 m of pavement: no gap between neighbouring pieces.
5. After warming up, take the median added time for growing and building together over five paired runs.
   Allow at most 0.8 s per place and 30,000 more triangles. Record individual misses separately.
6. Pictures: the places and cameras of the trial (in Cologne look into the centre), from above, at eye level and at junctions, beside those of `main`.

## Later, in this order

Parking on the road and cycle tracks (two more fields of the same kind), crossings and lines, the pavement as place for lamps and trees in
made-up towns, and measured areas such as the Dutch BGT, which then take the place of what is worked out. Then the grid city can
use it instead of its blocks. Not planned: lanes for turning, ramps at crossings, streets over each other.

## What speaks against it

It is a second way to draw streets beside the strips, until made-up towns use it, too. Two roads that meet on a slope
have planes of their own: at the centre they agree, at the edge of a wide junction there can be a step of some centimetres, which a strip
closes. If that shows, the junction needs a surface of its own after all.
