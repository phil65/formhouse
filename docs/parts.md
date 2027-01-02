# Parts: all shapes and their fields

<!-- Written by `bun scripts/format.ts` from `Part` in src/house/schema.ts and the guides in src/agent/parts.ts: change it there. -->

What `part(name, { … })` takes in the [file of a piece](props.md#the-file), and `parts` in a house.

One shape of a piece. All numbers are metres in the frame of the piece: x to the right, y to the back, z up, its front towards -y, the origin in the middle on the floor. Where the comment of a field begins with shapes ("Box, outline:"), it is for these; without that it is for all of them.

## Shapes

All but `piece` need a `surface`, too. The fields in the last column are only for some shapes, those that are not in the table are for all.

| `shape` | What it is | Needs | May have |
| --- | --- | --- | --- |
| `box` | with `round` edges | `size` | `round`, `bevel`, `top`, `cut` |
| `cylinder` | upright | `size` | `top`, `cut` |
| `sphere` | an egg, too, by its size | `size` | `hollow`, `half`, `cut` |
| `cone` | with its point at the top | `size` | `cut` |
| `cushion` | a soft, bulging box | `size` |  |
| `turned` | a `profile` turned around the vertical axis | `size`, `profile` | `cut` |
| `tube` | along a `path`, every rod, slanted leg or rail | `path`, `thick` | `top`, `profile`, `widths`, `bend`, `closed`, `sharp`, `foot` |
| `outline` | cut out of a board, also a thick one such as a wedge cushion: drawn as seen from its end and turned with `rotate` 90, so that x becomes the way to the back | `outline`, `thick` | `round`, `bevel`, `holes`, `smooth`, `flat`, `cut` |
| `body` | `sections` joined to a smooth skin | `sections` | `sharp`, `square`, `hollow`, `cut` |
| `sheet` | cloth between `lines`, or with `thick` a bent shell, such as a moulded seat with its back | `lines` | `thick`, `sag`, `folds` |
| `ring` | around the shortest side of its size, it stands on `at` | `size` | `thick`, `from`, `to` |
| `wheel` | as a ring, its `surface` is the tyre | `size` | `thick`, `spokes`, `accent` |
| `roof` | a `form` over a rectangle | `size` | `thick`, `form`, `ridge` |
| `hull` | flat faces around `points`, as a cloth drawn tight over them (a crystal, a rock, a hood) | `points` | `cut` |
| `text` | lettering that reads from the front | `size`, `text` | `font` |
| `piece` | a finished thing from the catalog as a part of this one | `piece` | `accent` |

## Fields

- **`name`**: `string`. To speak of it ("seat", "leg-1"); different for every part.
- **`size`**: `[number, number, number]`. Full extent in x, y, z before turning. A text of depth 0 is painted. Tube, outline, body, sheet and hull have none: their points say it.
- **`at`**: `[number, number, number]`. The middle of its lower face before it is turned, in the frame of the piece. Tube, outline, body, sheet and hull have their own points: it moves all of these.
- **`rotate`**: `number | [number, number, number]`. Degrees against the clock as seen from above, or [x, y, z], one after the other: x tips the top to the front, y to the right. It turns about `at`, so about the middle of the lower face, not of the part; of tube, outline, body, sheet and hull about the origin of their points.
- **`round`**: `number`. *box, outline*: radius of its edges in metres.
- **`bevel`**: `number`. *box, outline*: its edges are cut off flat instead, this far from the corner: a chamfer.
- **`top`**: `number`. *box, cylinder*: how wide it is at the top, as a share of its width below (tapered legs). *tube*: at the end of its path.
- **`profile`**: `P2[]`. *turned*: [width, height] from the bottom up, both as a share (0 to 1) of the size. *tube*: corners of its cross-section [across, up], both as a share of `thick`; across goes from the right of its way to the left.
- **`path`**: `[number, number, number][]`. *tube*: points in the object's frame it goes through, in a smooth curve.
- **`thick`**: `number | [number, number]`. *tube*: diameter, or [width, height] of a flat strip. *outline*: thickness of the board, half of it to the front and half to the back, or all upwards when `flat`. *sheet*: of the cloth or the shell, 0.006 without it. *ring*: width of the band, without it a round rod. *wheel*: of the tyre. *roof*: of the slopes, open below; without it, it is solid.
- **`widths`**: `number[]`. *tube*: its width at every point of the path.
- **`bend`**: `number`. *tube*: straight between the points, with corners of this radius (0: sharp ones).
- **`closed`**: `boolean`. *tube*: the end joins the beginning.
- **`sharp`**: `boolean`. *tube, body*: straight between the points instead of curved.
- **`foot`**: `boolean`. *tube*: it stands on its lower end, or on both of a hoop: cut level at the height where the path ends, however slanted it comes down. A slanted leg ends at z 0 and has its whole foot on the floor.
- **`outline`**: `P2[]`. *outline*: corners [x, z] seen from the front, or [x, y] from above when `flat`.
- **`holes`**: `P2[][]`. *outline*: lists of corners, each cut out of it.
- **`smooth`**: `boolean`. *outline*: a smooth curve through the corners.
- **`flat`**: `boolean`. *outline*: lies (a table top) instead of standing.
- **`sections`**: `number[][]`. *body*: cross-sections from the bottom up, [z, width, depth] or [z, width, depth, x, y] with their middle.
- **`square`**: `number`. *body*: 0 = round, 1 = nearly a rectangle.
- **`hollow`**: `number`. *body*: open at the top, with walls this thick (vases, tubs, baskets). *sphere*: with `half`, open below (a hood).
- **`half`**: `boolean`. *sphere*: only its upper half (a dome), which has the whole `size`.
- **`lines`**: `[number, number, number][][]`. *sheet*: two or more lines of points, all the same way. Each line is a smooth curve through its points, and from three lines on it also curves from one to the next: a shell. Round corners of it are more lines, shorter ones towards the edge.
- **`points`**: `[number, number, number][]`. *hull*: at least 4 points [x, y, z], in any order; those within are not seen.
- **`sag`**: `number`. *sheet*: how far it hangs down in the middle between the first and the last line.
- **`folds`**: `number`. *sheet*: how many folds it has along its lines (curtains).
- **`from`**: `number`. *ring*: only from here to there, in degrees: 0 is to the right (of one that lies), 90 up or at the back.
- **`to`**: `number`. *ring*: see `from`; without it 360.
- **`spokes`**: `number`. *wheel*: how many spokes, 8 without it; 0 is a full disc.
- **`form`**: `'gable' | 'hip' | 'tent' | 'shed' | 'gambrel' | 'mansard' | 'barrel'`. *roof*: gable, hip (all four sides slope), tent (to a point), shed (up to the back); steep below and flatter above with gables (gambrel) or on all sides (mansard); barrel (half round).
- **`ridge`**: `'x' | 'y'`. *roof*: which way the ridge goes; without it along the longer side.
- **`text`**: `string`. *text*: what it says.
- **`font`**: `'plain' | 'serif' | 'hand'`. *text*: plain without it.
- **`piece`**: `string`. *piece*: a type from the catalog.
- **`accent`**: `Surface`. *piece*: its second color. *wheel*: that of its rim, hub and spokes.
- **`mirror`**: `'x' | 'y' | 'xy'`. Makes copies on the other side: left/right (x), front/back (y), or all four corners.
- **`repeat`**: `Repeat | Repeat[]`. Makes copies in a row, around an axis or along a line; of a list each repeats all the ones before it.
- **`surface`**: `Surface`. Everything but a piece needs one.
- **`material`**: `Material`. What it is made of below its surface, for its mass: a word such as "oak", "steel" or "foam". Only where the surface doesn't say it: "wood", "glass" and "stone" do, a color, "plaster" and cloth over something don't.
- **`mass`**: `number`. What it weighs with all its copies, in kilograms, where volume and material can't tell: a motor, a solid weight. A piece that was put on another one by its file has its stated mass in its parts.
- **`glow`**: `boolean | number`. Shines (lamps, candles). A number also lights what is around it in the dark: 0.4 a candle, 1 a lamp, 1.5 a fire.
- **`rest`**: `boolean`. Things can stand on it, or somebody can sit there: a board, a seat, a table top.
- **`joint`**: `Joint`. It is part of a door, a drawer or a lid. Not with `mirror`: write both doors.
- **`cut`**: `Cut[]`. *box, cylinder, cone, sphere, turned, outline, body, hull*: what is taken out of it (a sink, a niche). What is in its way is still the whole part.

## `Repeat`

Copies of a part: with `step` or `to` in a row, with `around` around an axis, with `path` along a line.

- **`count`**: `number`. How many there are in the end, with the first.
- **`step`**: `[number, number, number]`. From one to the next; with `around` as well, it winds up like a stair.
- **`to`**: `[number, number, number]`. Instead: `at` of the last one.
- **`around`**: `'x' | 'y' | 'z' | [number, number, number]`. The axis they are around, or the way it points; each is turned with it.
- **`center`**: `[number, number, number]`. A point on that axis; without it the origin of the object.
- **`angle`**: `number`. Degrees from the first to the last, which stands there; without it, or from 360 on, as many steps as copies: all the way round.
- **`upright`**: `[number, number, number]`. Around an axis: they stay upright, hanging from this point of the first one (gondolas).
- **`path`**: `[number, number, number][]`. Points in the object's frame, a line as that of a tube. The part is made at the origin: `at` and all its points count from a place on the line, x the way it goes, y to its left.
- **`every`**: `number`. Path: metres from one to the next, instead of `count`.
- **`closed`**: `boolean`. Path: as of a tube.
- **`sharp`**: `boolean`
- **`bend`**: `number`

## `Joint`

What a door, a drawer or a lid moves on, in the frame of its piece. With `turn` a hinge, with `by` a slide; `open` of the object says which stand open.

- **`name`**: `string`. "left door": every part with a joint of that name moves with it, and has the same joint.
- **`at`**: `[number, number, number]`. Hinge: a point it turns about.
- **`axis`**: `'x' | 'y' | 'z'`. Hinge: the direction of its line; without it z, upright. x: a lid, or the door of an oven.
- **`turn`**: `number`. Hinge: degrees when it is wide open, against the clock as seen from above. A door in front with its hinge on the left opens with -100, on the right with 100. About x: 90 tips the top to the front, -80 lifts a lid with its hinge at the back.
- **`by`**: `[number, number, number]`. Slide: how far it moves when it is open, [x, y, z] in metres: a drawer [0, -0.4, 0].

## `Cut`

A shape taken out of a part, with the fields a part of that shape has. It is in the object's frame as the part is, not in that of the part: a hole through a turned box is turned with it.

- **`shape`**: `'box' | 'cylinder' | 'cone' | 'sphere' | 'turned' | 'outline' | 'body' | 'hull'`
- **`keep`**: `boolean`. The other way round: only what lies in this shape stays, what both have in common.
- **`size`**: `[number, number, number]`
- **`at`**: `[number, number, number]`
- **`rotate`**: `number | [number, number, number]`
- **`round`**: `number`
- **`bevel`**: `number`
- **`top`**: `number`
- **`profile`**: `P2[]`
- **`outline`**: `P2[]`. *outline*: corners [x, z] seen from the front, or [x, y] from above when `flat`.
- **`holes`**: `P2[][]`. *outline*: what stays within it.
- **`thick`**: `number`. *outline*: how deep it goes, to the front and the back of `at`, or upwards from it when `flat`.
- **`smooth`**: `boolean`
- **`flat`**: `boolean`
- **`sections`**: `number[][]`
- **`square`**: `number`
- **`sharp`**: `boolean`
- **`half`**: `boolean`
- **`hollow`**: `number`
- **`points`**: `[number, number, number][]`
- **`mirror`**: `'x' | 'y' | 'xy'`. Makes copies of this cut on the other side: left/right (x), front/back (y), or all four corners. Not with `keep`.
- **`repeat`**: `Repeat | Repeat[]`. Makes copies of this cut in a row, around an axis or along a line; counts towards the 60 cuts of a part. Not with `keep`.

## How to use them

The texts that agents get in a chat or in the workshop. `turn(…)` in them is only there, not in the file of a piece.

### Each shape in short

Parts are in the piece's own frame, in metres: x right, y back, z up, the front towards -y, the origin in the middle on the floor.

- box, cylinder, cone, sphere, cushion (upholstery): `size` [x, y, z], `at` = middle of the lower face, `rotate` [x, y, z] degrees around that point: x tips the top to the front, y to the right. `round` = radius of a box's edges (on nearly every box), `bevel` = cut off flat instead, `top` = width at the top as a share (legs under 1, pots over 1).
- turned: spun on a lathe, with `profile` [[width, height], ...] upwards, both 0 to 1 (width 0: a point): table legs, vases, candlesticks.
- tube: `path` [[x, y, z], ...], a smooth curve through the points (`sharp`: straight pieces with bent corners, `closed`: a ring), `thick` = diameter or [width, height] of a strip, `top` = its share at the end, `foot`: true cuts the end it stands on level. For every rod, slat, curved leg, armrest: give both ends. `widths`: one for every point (a neck, a leg). `bend`: straight pieces with corners of this radius. `profile`: a cross-section [[across, up], ...] in shares of `thick`: cornices, steps of a stand.
- outline: cut out of a board: `outline` [[x, z], ...] seen from the front, or [[x, y], ...] from above with `flat`; `thick`, `smooth` (curved through the corners), `holes`, `round`, `at` moves it. For chair backs, brackets, table tops, shelves; with `rotate`: 90 wedge cushions.
- body: a smooth skin over `sections` [[z, width, depth], ...] or [z, width, depth, x, y], from the bottom up; `square` 0 round to 1 boxy, `hollow` = thickness of the wall when open at the top. For jugs, tubs, lampshades, animals; lying: `rotate`: [90, 0, 0].
- wheel: `size`; it turns around its shortest side ([0.05, 0.6, 0.6] rolls to the front). `surface` = tyre, `accent` = rim, hub and `spokes` (12 a bicycle, 8 a cart, 5 a car, 0 a disc).
- ring: around the shortest side of `size`, too; `thick` = width of a band, else a rod; `from`, `to` in degrees (0 right, 90 up) for an arch. Wheels and rings stand on `at`, their lowest point: around a dial with its middle at z it is z - half the height.
- roof: `size`, `form` "gable"|"hip"|"tent"|"shed" (up to the back)|"gambrel"|"mansard"|"barrel", `ridge` "x"|"y", `thick` = open below.
- hull: flat faces around `points` [[x, y, z], ...], any order: crystals, rocks, a hood.
- sphere with `half`: a dome, with `hollow` open below; `rotate`: [-60, 0, 0] makes it a hood that opens to the front, [180, 0, 0] a bowl.
- sheet: cloth, with `thick` a bent shell, over `lines` [[[x, y, z], ...], ...], from one to the next; `sag`, `folds`. An awning: its back and front edge; a curtain: top and bottom, folds 8.
- text: `text`, `font` "plain"|"serif"|"hand", `size` [w, 0, h], solid with depth, `at`; reads from front.
- piece: a finished thing from the catalog: `piece`: "plant", `size`, `at`, `surface`, `accent`.
- All: `surface` (needed), `mirror` "x", "y" or "xy" makes the other side or all four, `glow`: true shines in its color, a number also lights the room (1: a lamp), `rest`: true on boards, seats and table tops to put things on.
- `repeat` makes copies of any part, instead of loops and sin/cos: {count, step: [x, y, z]} or {count, to: `at` of the last} in a row; {count, around: "x"|"y"|"z", center: [x, y, z]} around an axis (`angle` < 360: to the last copy); {count or every: metres, path: [[x, y, z], ...], closed, bend} along a line, where `at` counts from the line: x along it, y to its left. A list: rows of rows. The same on several parts repeats them together.
- Up to 400 m. Hundreds of `piece` or round parts are slow: use a pattern.

What makes a piece charming:

- Think of the real thing: its true size, what it is made of, the two or three details people know it by. A person sits on 0.45, works at 0.75; boards are 0.02 to 0.04 thick, legs 0.04 to 0.07, slats 0.02.
- Legs, frame, body, edges, then handles and what lies on it: 8 to 40 parts. Parts touch, nothing floats; what sits on a face sticks out by at least 0.003.
- Two or three colors that go together, real materials, one accent.

### Unusual shapes

One part with the right shape is better than twenty with worked out places. All of this mixes with the rest.

- `profile` of a tube, any cross-section swept along its path: [[across, up], ...], a closed outline in shares of `thick` [width, height]. across 0 is right of the way, 1 left of it, up 0 below, 1 above; the path is the middle. Going counter-clockwise around something, 0 is outside. Corners are mitred; `bend` rounds them.
  A crown moulding around a cupboard, 0.06 wide and high, further out at the top: {shape: "tube", closed: true, bend: 0, thick: [0.06, 0.06], path: [[-0.5, -0.25, 1.9], [0.5, -0.25, 1.9], [0.5, 0.25, 1.9], [-0.5, 0.25, 1.9]], profile: [[1, 0], [0.7, 0], [0.55, 0.4], [0.15, 0.6], [0, 0.8], [0, 1], [1, 1]], surface: "wood"}
  Also: picture frames, gutters, rails, kerbs, a bench around a corner, and a whole stand of a stadium with its steps in the profile, its seats a `repeat` along the same path.
- `widths` of a tube, one for every point of the path: what grows thinner or thicker on its way. Limbs of an animal go along the bones, shoulder, knee, hoof: {shape: "tube", path: [[0.1, -0.4, 0.95], [0.1, -0.45, 0.6], [0.1, -0.4, 0.33], [0.1, -0.43, 0.03]], widths: [0.22, 0.12, 0.07, 0.09]}. A neck is wide at the chest, a tail and a trunk are tubes, too, a branch thins to its tip; the body and the head are `body`, lying. Let them begin inside of each other.
- sheet: cloth between two or more `lines`, each with as many points as it needs; all run the same way. `sag` = how deep it hangs in between, `folds` go from the first line to the last. A blanket over an edge: lines behind it, on it, in front and down. A sail, a tent: lines that come together in nearly one point. A hammock: [[-1.4, -0.1, 1], [-1.4, 0.1, 1]], [[0, -0.5, 0.55], [0, 0, 0.4], [0, 0.5, 0.55]], [[1.4, -0.1, 1], [1.4, 0.1, 1]].
- sheet with `thick`: a shell bent both ways, as a moulded seat with its back, an armchair or a slide. Each line is a curve through its points, and from three lines on it curves from one to the next, too: put them closer where it bends. Seat and back of a chair, from its front edge up:
  {shape: "sheet", thick: 0.014, surface: "wood", lines: [[[-0.2, -0.22, 0.42], [0, -0.23, 0.41], [0.2, -0.22, 0.42]], [[-0.22, 0, 0.45], [0, 0, 0.42], [0.22, 0, 0.45]], [[-0.21, 0.17, 0.5], [0, 0.2, 0.46], [0.21, 0.17, 0.5]], [[-0.21, 0.23, 0.68], [0, 0.27, 0.68], [0.21, 0.23, 0.68]], [[-0.13, 0.26, 0.83], [0, 0.29, 0.84], [0.13, 0.26, 0.83]]]}
  Narrower lines towards an edge round its corners; it is up to `thick` larger than its lines.
- Slanted legs: a tube with `foot`: true ends at z 0 and stands with its whole foot on the floor; without it the end is cut square and dips in.
- A wedge (a back cushion, a ramp, a side of a stair): `outline` as seen from its end, [[to the back, up], ...], `thick` = how long it is, `rotate`: 90, `round` for upholstery: {shape: "outline", outline: [[-0.1, 0], [0.13, 0], [0.21, 0.36], [0.12, 0.37]], thick: 0.7, round: 0.025, at: [0, 0.2, 0.42], rotate: 90, surface: "fabric"}
- hull: only the corners, the faces between them come by themselves; a point within is not seen. For crystals, faceted lamps, rocks, ramps, everything that goes from one flat shape to another. A hood over a stove, from a rectangle up to the pipe:
  {shape: "hull", points: [[-0.45, -0.3, 1.5], [0.45, -0.3, 1.5], [0.45, 0.2, 1.5], [-0.45, 0.2, 1.5], [-0.12, -0.04, 2], [0.12, -0.04, 2], [0.12, 0.2, 2], [-0.12, 0.2, 2]], surface: "#c9ccd0"}
- `bevel` in the place of `round`, on a box or an outline: its edges are cut off flat, this far from the corner: picture frames, plinths, cut glass, stone.
- Half a sphere, `hollow`: a dome over `at`. A shell one sits in (a beach chair, an egg chair) is open to the front: rotate [-90, 0, 0] turns the opening straight to the front, its middle at the height of `at`; [-60, 0, 0] leaves a roof over the head.
- `repeat` around an axis with `step`: a winding stair, {count: 14, around: "z", angle: 300, step: [0, 0, 0.19]}. With `upright`, the point each hangs from: the gondolas of a Ferris wheel don't turn over. A list goes from the inside out: [{count: 4, step: [0.3, 0, 0]}, {count: 6, around: "z"}] is six groups of four. `every` along a path sets lamps, posts, balusters as far apart as you say; they turn with the way.
- Around a corner, in a program: arc({center: [x, y], radius, from, to, z}) gives `path` and `bend` of a lying arc, degrees as of a ring, the path in the middle of the tube: {...arc({radius: 12, from: 0, to: 90, z: 1}), shape: "tube", thick: [0.4, 0.4], surface: "concrete"}, or {count: 20, ...arc(…)} as a `repeat`. It meets straight pieces at both ends without a gap, where a smooth `path` through points of a circle is cut askew. For an `outline` or `holes`, arcPoints({center, radius, from, to, steps}) gives 2D corners [x, z] on a circle or ellipse (`radius`: r or [rx, ry]), and offset(points, by) shifts a closed outline outwards (> 0) or inwards (< 0) with sharp corners for frames, rims and inlays.
- A pattern on a tube or another bent part is in real metres, but laid on from the side it faces, not along its way: around a corner it is up to 1.4 times as wide, and it does not turn with it.
- ring with `from` and `to`: arches, handles, a crescent; with `thick` = a band.
- `material`: what a part is of below a color, paint or cloth, "oak", "steel", "foam". Nobody sees it: only for what the piece weighs. `mass`: kilograms of a part with its copies, where that can't tell (a motor).
- In a program, what has a formula: a star or a gear is an `outline` with points on two radii, a spring a tube along a helix, a wave an outline of a sine. Then `turn(names, {about, toward})` leans a whole group, built upright, with everything on it: a telescope, a crane's arm, an open umbrella.

### Cut out, set back, open

`cut` takes shapes out of a part: {shape: "box", size: [1.2, 0.6, 0.04], at: [0, 0, 0.86], round: 0.008, surface: "marble", cut: [{shape: "box", size: [0.5, 0.4, 0.1], at: [-0.2, 0, 0.83], round: 0.03}, {shape: "sphere", size: [0.3, 0.3, 0.06], at: [0.4, 0, 0.87]}]} is a worktop with a hole for a sink and a shallow bowl.

- What has an inside can be cut and can cut: box, cylinder, cone, sphere, turned, outline, body, hull, with all their fields, but a cut has no surface: inside it looks as the part does. Up to 60 in a part, in any direction, over each other and over its edges.
- Their place is in the frame of the piece, not of the part: write another `at` for both. Let a cut stand out of the face it opens, by 0.01 or more; the rest is the thickness that stays. In a turned part: the same `rotate` in each cut.
- `keep`: true turns it round: only what lies in this shape stays, what both have in common. A lens is a sphere with a sphere to keep, a rounded table top with a flat front a cylinder with a box to keep; {shape: "sphere", size: [0.5, 0.5, 0.5], cut: [{shape: "box", size: [1, 1, 0.3], keep: true}, {shape: "cylinder", size: [0.42, 0.42, 1], at: [0, 0, 0.03]}]} is a bowl with a flat rim.
- A cut can have `repeat` and `mirror` as a part does (not with `keep`); copies count towards the 60 cuts of a part. The same hole through several parts, in a program: `cutAll(parts, cuts)` gives the parts back, each with the cuts that go through it (in the workshop: `cutAll(names, cuts)` on what is there); parts they don't meet stay as they are, and a row made with `repeat` becomes one part for each copy.
- A sink is a part of its own: hang it into the hole. For other things the part is still a whole one: they go onto it, not into a niche. What stands in a niche is best a part of the same piece.
- Holes straight through a board are `holes` of an outline, which is simpler.

Without cuts, a panelled door: a frame with holes and one thin board behind them:

```js
[{shape: "outline", thick: 0.04, outline: [[-0.4, 0], [0.4, 0], [0.4, 2], [-0.4, 2]], holes: [[[-0.29, 0.2], [0.29, 0.2], [0.29, 0.85], [-0.29, 0.85]], [[-0.29, 0.97], [0.29, 0.97], [0.29, 1.88], [-0.29, 1.88]]], surface: "wood:#a9794f"},
{shape: "box", size: [0.7, 0.016, 1.9], at: [0, 0, 0.05], surface: "wood:#b98a5e"},
{shape: "sphere", size: [0.05, 0.05, 0.05], at: [0.345, -0.045, 0.98], surface: "#c9a35a"}]
```

An open cupboard: five boards, and shelves between them:

```js
[{shape: "box", size: [0.02, 0.36, 1.6], at: [0.44, 0, 0], mirror: "x", surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.36, 0.02], at: [0, 0, 0.06], surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.36, 0.02], at: [0, 0, 1.58], surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.01, 1.5], at: [0, 0.17, 0.08], surface: "wood:#b98a5e"},
{shape: "box", size: [0.86, 0.33, 0.02], at: [0, 0, 0.56], surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.33, 0.02], at: [0, 0, 1.07], surface: "wood:#a9794f"}]
```
