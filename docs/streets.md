# Streets from house front to house front

Design, 2027-01-02. Before it: opinions of GPT-6.3 Astra and Gemini 4 Neon, asked without a proposal, and a trial
(branch `trial/streets`, `src/build/scenery/trial.ts`) whose pictures decided it. Not built yet.

## Before

A way is a line with one width, drawn as one strip of one material, and beside it is meadow. From house front to house
front there are 20.3 m in the median in Cologne's Südstadt, of which 5.5 m are drawn; 15.5 and 3.2 in SoHo, 8.1 and 4.5 in
Rothenburg. The rest is grass. Of 311 streets for cars at the 16 places OSM knows the surface of 82 % and the pavements
of 41 %; the import reads neither.

## The decision

1. **The centre line stays the address of a street**, and `wide` stays the road between the kerbs. Plots, lamps, signs, cars
   and bridges go by it and are right as they are.
2. **A way says what lies beside its road**: `walk`, `surface`, `kerb`. Nothing else is written in a file.
3. **The areas are worked out once, in growing** (`Grown.paving`), and drawing, walking, grass and trees all read them.
4. **Roads first, pavements get what is left.** Junctions come out of that by themselves. No junction is ever constructed.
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
| `walk` | Pavement beside the road: metres, `fronts` (paved as far as the houses), or `[left, right]` of these. 0 or left out: none. Left and right as one walks along `line`. |
| `surface` | Of the road, one of the ground's surfaces. Left out: as today. |
| `kerb` | How much higher the pavement is, 0 to 0.2 m. 0.12 when left out. With 0 road and pavement are one surface, with the road's. |

`walk` is allowed on `street`, `lane` and `alley`, not on `footpath` and `stairs` (a fault).

### `fronts`

At stations every 2.5 m, to each side, from the kerb to the first wall of a house (the edges of its `groundOf`), at most 16 m
from the centre line. Before that it ends at the road of another way, an `open`, water with its quay, and a railway
(half the gauge and 1 m). Where no wall is met, a gap in a row takes the median of the four stations before and after it, when
at least three of these meet one; else the pavement is 2 m wide.

## The areas

`src/scenery/paving.ts`, called in `grownFrom` after the ground and before the trees, only when a way has one of the fields.

```ts
interface Paved {
  way: string
  is: 'road' | 'walk'
  surface: Surface
  /** Convex, counter-clockwise, disjoint from all others. */
  outline: P2[]
  /** Its height at [x, y]: z = a + b·x + c·y. It is a plane, for the height runs evenly along each piece of the line and is level across. */
  plane: [number, number, number]
}
interface Paving { pieces: Paved[]; kerbs: [P2, P2][] }
```

- **Every** road, lane and alley is in it once one way has a field, also those without one: else two ways of drawing meet at
  junctions. Footpaths, stairs, bridges and their ramps stay as they are, and nothing is laid where a bridge is.
- Order: roads (streets, lanes, alleys; wider before narrower; then by id), then pavements in the same order. Each new piece loses
  what earlier ones cover (`subtractEach`, by cells of 8 m as in the trial's `Taken`; slivers under 0.001 m² go).
- All of it loses squares and yards (they lie over the ways today, too), water and quays. Pavements also lose greens and railways.
  Houses are not subtracted here: `cutSurfaces` does that in drawing, and `standAt` asks for houses first.
- **Corners**: between two neighbouring arms of a junction whose kerbs meet at less than 160°, the road gets the piece between
  the corner and an arc that touches both kerbs: radius 4 m, for lanes and alleys 1.5 m, less where a house or an arm is too near.
  From the corner it is a fan of triangles, laid as road before the pavements.
- **Islands**: land that is enclosed by paving, squares and houses alone and smaller than 60 m² is paved as pavement, at the height of
  the nearest piece. Greens that a source names stay.
- **Kerbs** are the edges where road and pavement touch and differ in height. Not lines of their own.
- It is data of the place: same numbers in every runtime (`reach`, no `Math.hypot`), part of `digest` and freezing.

## Drawing

In `landSteps`: with `paving` the strips of roads, lanes and alleys are left out (`rowsOf`, `raisedWay`), and the pieces are drawn with one mesh per
surface, textures by world coordinates so that no seam shows. Kerbs get a face and a stone 16 cm wide.

**The land is cut out below the paving** with the same cutter as below houses: a pavement ten metres wide is level across and the
land is not, so it would show through. Along the outer edges masonry closes what opens, downwards and upwards (as `foundations`).
Grass keeps off (`bareOf` in `meadow.ts`), and so do patches and creeping edges.

## Walking and standing

`standAt` asks in this order: house, bridge, quay, square, **paving (the plane of the piece there)**, then as today. A point is found by cells,
not by going through all pieces. `layout.isPaved` and `Site.isPaved` mean "no car and no tree here": pavements count for trees that are made up,
not for cars, lamps, signs, hydrants and trees that a source puts there.

Plots that line a way (`plotsBeside`) begin behind a pavement given in metres. With `fronts` they keep their setback.

## The import

- `GeoWay` gets `surface`, `walk`, `kerb` and `guessed?: true`. `parseOverpass` reads `surface`, `sidewalk`, `sidewalk:left|right|both` (also `:width`).
  `separate` counts as there. The ways of their own (`footway=sidewalk`) stay left out.
- **Width**: lanes count only what drives. Without a `width` tag a road is never narrower than usual for its kind, as long as 1 m is left on each
  side before the fronts. Greene Street has one lane, 3.2 m, and is 5.5 m then.
- **`guessStreets(scene)`** in `src/geo/streets.ts`, run by `buildGeoScenery` beside `guessRoofs`, fills what is open, side by side:
  - houses within 8 m of the kerb along at least half of that side: `fronts`;
  - front to front less than 9 m in the median and not a `street`: `fronts` on both sides with `kerb: 0`;
  - else, if there are houses within 30 m: 2 m for a street, none for lanes and alleys;
  - an alley only gets the second rule.
  - A source that says `no` gets 0, unless the second rule applies: then there is no pavement because all of it is one.
- **Chaining** (`chainWays`): turning a way around swaps left and right. Ways are joined when their surfaces and kerbs are the same and each side is
  the same word or differs by less than 1 m. No place may lose a way to the limit of 80 through that: then the difference gives way.
- Overture has `road_surface`; the rest is guessed.

## Checked by

1. Five layouts, the cities and all examples without the fields: `grown` and the built triangles identical to `main`.
2. At the 16 places, flat and with their heights: no two pieces overlap by more than 0.01 m²; no piece in water, on a green or in a house after
   cutting; land drawn over paving: none; `standAt` and the drawn surface differ by at most 2 cm at 2,000 points each.
3. Between kerb and front, where `fronts` is set: at least 97 % paved. No island under 60 m².
4. Added time for a place in growing and building together: at most 0.8 s; added triangles at most 30,000.
5. Pictures: the places and cameras of the trial, from above, at eye level and at junctions, beside those of `main`.

## Later, in this order

Parking on the road and cycle tracks (two more fields of the same kind), crossings and lines, the pavement as place for lamps and trees in
made-up towns, and measured areas such as the Dutch BGT, which then take the place of what is worked out. Then the grid city can
use it instead of its blocks. Not planned: lanes for turning, ramps at crossings, streets over each other.

## What speaks against it

It is a second way to draw streets beside the strips, until made-up towns use it, too. Two roads that meet on a slope
have planes of their own: at the centre they agree, at the edge of a wide junction there can be a step of some centimetres, which a strip
closes. If that shows, the junction needs a surface of its own after all.
