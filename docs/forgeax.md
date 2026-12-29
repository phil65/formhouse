# What to take from ForgeAX

Designs, not decided and not built (2026-12-29), but for [cuts in parts](#3-cuts-in-parts), which are. [ForgeAX Engine](https://github.com/ForgeAX/forgeax-engine) is a TypeScript engine for games
that agents build: WebGPU, a core of its own in Rust, entities with components. This file says what is worth taking for houses and how it would
go in here, so that nobody has to clone it again (some 390 MB with history of one commit).

Read at commit `0ae96de42d466efc00024b0ac44f48a16266c824`; all links below lead to it. Only read: nothing of it was run, and no cost given here is
measured. Its licence is Apache-2.0, ours MIT: ideas and formulas are free, **copied code** would need its licence and notice beside it. So write our own.

| | Idea | Gain | Effort | Format changes |
| --- | --- | --- | --- | --- |
| 1 | [Things that open](#1-things-that-open) and what is in their way | large | large, in five steps | yes, optional fields |
| 2 | [Ambient occlusion](#2-ambient-occlusion) | large, on every picture | medium | no |
| 3 | [Cuts in parts](#3-cuts-in-parts): built | medium | small, then medium | yes, one optional field |
| 4 | [Numbers with a picture](#4-numbers-with-a-picture) | medium | small | no |
| 5 | [Trees](#5-trees) | medium, for sceneries | medium | no |
| 6 | [A piece next to its photo](#6-a-piece-next-to-its-photo) | uncertain | medium | no |
| 7 | [Blind comparisons](#7-blind-comparisons) | tells whether the rest helps | small, each run costs tokens | no |

Order: 1a (doors of rooms, no change of the format), 2, the rest of 1, then 4.

## 1. Things that open

**There.** A [rig](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/reference/rig.md)
is a table of joints over a model: `fixed`, `revolute` (degrees about an axis), `prismatic` (metres along one), `spherical`, each with a
parent, a rest position and `limits`. Faces are bound to a joint. A path of poses is scanned for collisions
([`interference.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/interference.ts),
`scanPath`; [`rig.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/rig.ts), `motionBounds`):

1. Samples every 0.05 of the path and at every key.
2. An interval is halved while two parts that could meet in it may move more than `maxTravel` (5 mm) against each other. The bound for a box with
   middle c and radius r: `(slide + Σ angle·(distance of c from the axis + r)) / (1 − Σ angle)`, not usable from 0.5 rad on
   ([`interference_motion.rs`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling-kernel/rust/crates/kernel-core/src/query/interference_motion.rs),
   `node_travel`). So nothing thicker than that passes through unseen.
3. The first contact is bisected six times.
4. Findings are `confirmed` (deeper than 0.1 mm), `candidate` (touches), `clearance` (closer than wished) or `designed`: pairs that are meant to touch,
   such as a hinge, are declared. `suggestedMove` is the shortest shift that was tried and clears it.
5. `stopReport` looks at both ends: does it land on its stop, run into it, or meet it halfway?

**Here.** Doors of rooms move (`leafOf` and `moveLeaf` in `src/build/openings.ts`, `usuallyOpen` in `src/house/switch.ts`), but nothing checks what stands
in their way: open in [ideas.md](ideas.md). Furniture is rigid. `checkMotion` in `src/house/motion.ts` has nearly all that a check needs: `shapeOf`, `blocks`,
`depth` (two turned boxes), `hitsAt`, steps of 3 cm.

### The format

Joints are a table at the object, for a door is several parts (leaf, planks, knob):

```json
{ "type": "custom",
  "joints": [
    { "name": "left door", "kind": "hinge", "at": [-0.73, -0.29, 0], "turn": -100 },
    { "name": "drawer", "kind": "slide", "by": [0, -0.4, 0] }
  ],
  "parts": [{ "name": "leaf 1", "joint": "left door", "shape": "box" }],
  "open": ["drawer"] }
```

- In the piece's own frame: x right, y back, z up, the front towards −y. `at` is a point on the hinge line, `axis` is `z` when not said (`x` for an oven or a lid).
- `turn` in degrees, against the clock seen from above: a door with its hinge on the left opens to the front with −100, on the right with +100.
- `by` is the way in metres. Everything in between is the share 0 to 1, as `DoorLeaf.open(share)`.
- `open`: `true` for all, or names. Without it all is shut. Objects have `on` for lamps, so not that word.
- Errors: a joint nobody hangs on, a part with an unknown joint, two joints of one name. A part with `mirror` on a joint is one too: its copies would
  all turn around one hinge. Say "write both doors".
- All fields optional, so every old house stays valid.
- Left out on purpose: chains of joints, closed loops, gears, weights and motors. A drawer behind a door is two joints side by side.

Programs get `joint(name, { … })` beside `part()`, in the workshop and in `*.prop.ts`. An agent gets signs wrong, so check it: if the leaf is deeper in the piece's other
parts halfway than shut, say "opens into the piece: turn it the other way".

### Building it

- `custom()` in `src/build/objects.ts` puts all parts into one mesh per surface. Parts on a joint need a collection of their own and become a group with
  `userData.joint`. Costs one draw call per surface and joint; sceneries build everything shut and merged.
- **The trap:** a `size` stretches the whole piece unevenly. Turning inside a stretched group shears it. So stretch shapes, `at` and `by` first, turn after.
- `leafIn` becomes "what moves in here" for both, doors and furniture.
- What opens needs an inside. The catalog's wardrobe is a solid block with doors on it (`src/build/objects/living.ts`): it needs sides, back, a shelf and a rail.
- Catalog types take their joints from one function in `src/house/joints.ts`, which their builders read too (the wardrobe has `max(1, round(width / 0.5))` doors). `src/house` must
  not import `src/build`, and the check must not drift from the picture.

### The check

`checkSwing` in `src/house/swing.ts`, for joints and for doors of rooms:

1. The moving boxes at share s: `partBoxes`, turned about the hinge as `Block`s. A room's door is one block, as wide as its opening and 4 cm thick, turned up to `INNER_TURN`.
2. Steps so that the corner farthest from the hinge moves 3 cm at most: for one hinge the way is exactly angle × distance, no bound needed.
3. `hitsAt` against everything else. For that `surroundings(house, motion, index)` has to take what is away instead of a motion. The piece itself is left out, and so is what stands on it.
4. Bisect the first contact six times; that gives how far it opens.
5. Warn below 70° of a door or 60 % of a drawer, as a kind of its own (`opens`): `wardrobe: its left door opens 40° only, then meets bed. 0.35 m more between them would do.` The distance is tried
   before it is said. Nothing if `door` already warns about the same two.

Only for what has joints, and only against what is near: `checkHouse` is slow enough in large houses ([rust.md](rust.md)).

### Steps

- **1a** The check for doors of rooms; `leafOf` can say how far one opens. No new field.
- **1b** Joints of custom pieces: format, building, tap to open (`switched`), the texts for the agent.
- **1c** The check for them.
- **1d** Wardrobe, dresser, fridge and oven of the catalog and of `pieces/`, with an inside.
- **1e** Films: `open` for `wardrobe/left door`, as for doors.

Tests: a wardrobe 40 cm from a bed warns and one at 1 m does not; a stretched piece keeps right angles while open; an old house is built as before.

## 2. Ambient occlusion

**There.** Two methods with defaults in
[`ssao-config.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/render-kernel/src/host-bridge/contracts/ssao-config.ts):
intensity 0.5, power 2, fading out from 80 m; for GTAO two angles, a filter 5 wide, falloff up to 2, 4 / 10 / 16 samples. They compare theirs with the one of three.js in
[`gtao-response.mjs`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/apps/parity/color-lighting/src/gtao-response.mjs).
Their [global illumination](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/render/features/global-illumination.md)
needs ray tracing in the card and is off in browsers: nothing for us.

**Here.** `src/view/stage.ts` has a sun with shadows, light from the sky (`environment`), a fill and lamps. What stands in a corner or under a table gets as much
sky light as the middle of the room, so furniture seems to float.

**Design.** `GTAOPass` of three.js (`three/addons/postprocessing/GTAOPass.js`, WebGL, no new dependency) in `Stage.render`:

1. The scene into a half-float target with 4 samples: drawing into a target loses the canvas's smoothing.
2. Depth and normals in a pass of our own, handed over with `setGBuffer(depth, normal)`.
3. The pass, then `OutputPass`: tone mapping and sRGB are only applied by three.js when it draws to the canvas.

Known from reading the pass:

- Its own depth pass hides points and lines only. **Glass would count as solid** and get dark edges: hide what is transparent there. Hence our own pass.
- It darkens everything, sun and lamps too, though only the sky's light should be. So start at `blendIntensity` 0.6 and look at sunny spots and glowing things.
- `radius` is in metres (0.25 by default); 0.3 to 0.5 for rooms. One value cannot suit a cup and a village: by the size of what is seen.
- `Stage.shoot` changes size and pixel ratio: all targets have to follow. `film` pictures are drawn in `reel.ts`, which needs it as well.

**When.** In pictures, films and once the view stands still; not while it moves on a slow machine. `Pace` already draws again 250 ms after the last movement: do it there, faded in over
0.2 s so that nothing jumps. An option of the stage, `occlusion: 'still' | 'always' | 'off'`, off for renderers without a card.

**Cost, to measure first**: all draw calls once more, two or three full-screen passes. Before deciding: the example house, living room, kitchen and outside, before and after, with ms per
picture at 1 and 2 pixels per point on a weak card.

## 3. Cuts in parts

**There.** [Solids](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/features/procedural-modeling.md)
with `cut`, `inset` (a face set back within a frame), `shell` and `bevel`, in Rust as WebAssembly (1 MB for the small one).
[booleans.md](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/reference/booleans.md) has rules worth keeping whatever does the cutting:

- Both shapes closed, faces outwards. Cutters that don't touch are joined and cut at once.
- A cut that takes nothing away is an error, with the gap between the two in the message.
- Slivers narrower than 1/1000 of the diagonal are collapsed. No point of the result lies outside of the target's box.
- A test without pictures: `V(A − B) = V(A) − V(A ∩ B)`.

**Here, before.** Holes only in boards (`outline` with `holes`). No sink in a worktop that isn't flat, no niche in a block.

**Built** (3a and 3b), without a library and without a new dependency:

- **3a:** a panelled door (an `outline` with holes, a thin box behind it) and an open cupboard of boards are in the guide `cuts` (`CUTS_GUIDE` in `src/agent/parts.ts`). Both need no `cut`.
- **3b:** `cut` on a part, a list of shapes in the frame of the piece:
  `{ shape: 'box', size: [1, 0.6, 0.9], cut: [{ shape: 'box', size: [0.5, 0.4, 0.2], at: [0, 0, 0.75] }] }`. They have fields of their own (`Cut` in `schema.ts`): no `surface`, `cut`, `mirror`, `round` or `top`.
- What is cut is a box without `round` and `top`; it may be turned. What cuts is a box, a `cylinder` or an `outline`, straight along an axis of that box. A box may be turned around one of them. Several in one part, also over each
  other and over the edge; the round and slanted ones among them all go the same way, boxes go with any.
- **Not split into boxes** (`src/house/carve.ts`): seen along the common axis the box is cut into strips from corner to corner, and by height into layers. Each cell is full or empty, and faces are only where full meets empty. So
  there are none inside, and all share their corners: the mesh is closed, and no light gets through between two faces. It is one geometry, so the texture runs on.
- `src/house/cuts.ts` makes such prisms of the shapes and says what is wrong: a cut that takes nothing away (with the gap), all of it gone, askew, two ways in one part, more than 600 corners. The check and the picture use the same.
- A skin thinner than 0.2 mm is not left standing: files are rounded to 0.1 mm, and a flush cut in a piece that is turned on another has to stay flush.
- `partBoxes` and what is in the way (`filled.ts`) stay the whole box: a thing that is put on it stands on top, also over the hole. The guide says so.

**Left:**

- Things that stand in a niche by themselves: `{ on: id }` would have to know its floor. For now they are parts of the same piece.
- Cuts in other shapes: a cylinder upright could be cut in the same way (its outline in the place of the box's). Rounded edges, balls and cones need real booleans.
- `cut` with `round`: agents round nearly every box, and here they can't.
- A smooth outline of 240 corners makes some thousand triangles, for each strip goes through the whole box.
- `inset`, `shell` and `bevel`.

## 4. Numbers with a picture

**There.** [`dev look`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/devkit/features/devkit-cli-workflow.md) takes several cameras
in one call and gives numbers for rectangles of each picture
([`look-regions.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/devkit/src/look-regions.ts)), and for single pixels the light before tone
mapping with the thing, material and point there. A [heat map](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/devkit/src/luminance-heatmap.ts)
shows brightness in stops. Per rectangle, from sRGB pixels made linear:

- brightness `Y = 0.2126 r + 0.7152 g + 0.0722 b`: mean, and the values at 10 % and 90 % of the sorted list;
- contrast `(p90 − p10) / (p90 + p10)`;
- colourfulness: mean `√(a² + b²)` in OKLab;
- fine structure: mean difference of a pixel's brightness from that of its four neighbours, 0 to 255.

**Here.** `look()` gives a picture; `sees` names what is in the middle of the person's view. "The kitchen is too dark" is judged by eye.

**Design.** An agent does not know rectangles, it knows ids. `look({ view: 'ground', focus: 'kitchen', measure: ['counter', 'sink'] })`: `Stage.shoot` projects the box of each onto the
picture, reads the pixels before the JPEG is made, and the text beside the picture says

`brightness 0.18 (darkest tenth 0.02, brightest 0.61); counter 0.09, half hidden; sink 0.31`

- Numbers of the picture after tone mapping, not lux: good to compare before and after from the same camera, no more. Say that in the guide.
- What is hidden is not measured: a few rays per box (`Stage.hidden`), and "hidden" instead of a number.
- `at: [x, y]` in a picture gives id, surface and point, with `Stage.hit`: "what is the dark spot on the left?".
- Only when asked for: prompts have a limit (`test/tools.test.ts`), numbers nobody needs cost as well.

## 5. Trees

**There.** Pure functions in [`foliage/`](https://github.com/ForgeAX/forgeax-engine/tree/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/foliage), explained in
[foliage-and-surfaces.md](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/features/foliage-and-surfaces.md).

*Branches* ([`branch-graph.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/foliage/branch-graph.ts)), level by level:

- `count` children on each parent, spread from 25 % to 95 % of its length; around it each is turned by the golden angle (2.39996 rad), or in whorls (firs), pairs or two rows.
- Angle to the parent by chance from a range; length × (1 ± variance).
- Thickness at most `parent's thickness there × count^(−1/2.5)`, so branches never carry more wood than their trunk.
- Each grows in 4 pieces. Per piece the direction gets `gnarl / √pieces` of chance to both sides and `tropism / pieces` of a pull (down for a willow, up for a poplar), then is made length 1.
- The last level gives anchors: point, direction, thickness.

*Leaves* ([`ribbon.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/foliage/ribbon.ts),
[`scatter.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/foliage/scatter.ts)): cards of 0.5 to 1.5 m, two or three crossed, at least 35 %
of the texture empty, cut off at alpha 0.38 to 0.45. Scattered over the outer skin of some ellipsoids; points inside another ellipsoid are dropped.

*Shading* ([`normal-transfer.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/foliage/normal-transfer.ts)), the best trick of all: a card is
not lit by its own normal but by that of the crown. The crown is a smooth union of ellipsoids, and its gradient at the point is the normal. For one with middle c and radii r:

```text
k = |(p − c) / r|          d = (k − 1) · ∛(rx·ry·rz)          g = (p − c) / r² · ∛(rx·ry·rz) / k
two of them, with K = 0.25 (× the mean of their weights):
if |d1 − d2| ≥ K: the smaller one and its g
else h = (K − |d1 − d2|) / K, d = min(d1, d2) − K·h²/4,
     g = (1 − h/2) · g of the smaller + (h/2) · g of the other
normal = g made length 1, turned a little upwards
```

**Here.** `src/build/scenery/trees.ts`: `round` is five dented balls on a trunk, `fir` three cones. One instanced mesh per kind with colours at the points.

**Design.** The five balls *are* such ellipsoids. So a first step needs no branches:

1. Balls at 85 % and darker, as the inside of the crown. Normals of the whole crown from the formula above, so the joints between balls disappear.
2. Some 120 crossed cards on the skin, normals from the same formula, a second instanced mesh with a computed leaf texture and `alphaTest`.
3. **The trap:** with `DoubleSide` three.js turns the normal around at the back and those cards go black (the shrub in that file has met it). Each card twice, with opposite winding and
   the same normals, and `FrontSide`.
4. Branches after that, for `bare`, which is hand-made now, and where one looks into a crown.

Some 1,000 triangles a tree instead of 400, with up to 400 trees and shadows: cards only near the camera's part of a place, or as an option of `buildScenery`. Chance comes from `dice.ts`, never
`Math.random`. Firs get whorls instead of cones, later.

## 6. A piece next to its photo

**There.** [`visual-compare.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/tools/visual-compare.ts) puts a picture and a reference on the same
grid and tells facts, no verdict; [`visual-mask.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/tools/visual-mask.ts) cuts out the subject:

1. The background is the median colour of the border. A pixel belongs to the subject when its RGB distance (0 to 1 each) is over `max(0.06, 3 × the border's own deviation)`.
2. If less than 90 % of the border is background, it says "not uniform" and compares nothing.
3. Both subjects are scaled to a grid of 192 × 192 by their boxes.
4. Overlap of the outlines (shared / all), what is only in one, holes that are enclosed, difference in colour (CIEDE2000), edges on both.

[`visual-reference.ts`](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/modeling/src/tools/visual-reference.ts) reads drawings with front, side and top in one sheet.

**Here.** The workshop's prompt says to compare the pictures with the photo, by eye.

**Design.** `compare(photo, { outline })` in the workshop:

- Photos of a flat have no plain background. So the agent gives the outline of the piece in the photo as a polygon; only without one the border's colour is tried.
- Photos have no known camera. Draw the piece's mask from some 24 directions and 3 heights at 96 × 96, take the best overlap, then compare from there and say from where.
- Answer in words: `outline 81 % the same, seen from the front right; the photo has more at the top left (a higher back), yours more below (legs too thick)`, plus one sheet with both.
- One view says nothing about depth, and a number tempts to work for the number: a help to look closer, never a goal.
- It all happens in the page; no photo leaves it.

Try by hand with three photos first whether an agent finds its mistakes better with it.

## 7. Blind comparisons

**There.** A [skill](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/skills/forgeax-engine-vsthree/SKILL.md) lets the same model build the same scene
twice, with their engine and with plain three.js, and a person votes without knowing which is which. Worth keeping:

- Both get word for word the same task, and it never names a function: what is found without a hint counts, and is counted.
- Four fixed pictures: whole, middle, close, from above.
- A or B is drawn by lot for each task and kept in a file of its own. Times and tokens stay hidden until the vote is in.
- One HTML file with both pictures and buttons, a key to flip between them.
- After that every loss gets one of four causes: drawing, awkward or missing functions, tools too slow, documentation.

**Design.** For a change of prompt, guide or tool here: two versions, five tasks (furnish a room, a piece from words, a house from wishes, repair a house with faults, a film), the same model.

- Kept are the house files, not pictures: these are taken afterwards by one version from the same four places.
- By numbers: warnings left, failed programs, calls, tokens, seconds, functions used.
- By eye: a person, or a model of another vendor that sees each pair in both orders (they like the first one).
- Small: ten runs a round. Five tasks show a large difference, never a small one.

## Smaller things

- **Ways for figures**: they bake a [navigation mesh](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/packages/geometry/features/navigation-navmesh.md) with Recast from the size
  of the walker, step and slope. In a house, rooms joined by doors and stairs with `src/house/ways.ts` in each will do ([ideas.md](ideas.md)). Worth having from theirs: different answers for "no floor near that point" and "no way there".
- **Errors that carry the way out**: a shell too thick says which thickness would do, a cut that misses says how far off it is. We do that in many places; joints and cuts should from the start.
- **What a game may change alone** ([principles](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/PRINCIPLES.md)): can one thing be replaced and all else kept? A good question for looks and styles.

## Looked at and left

- **Their model of objects** (entities, parents, prefabs with overrides, assets with GUIDs): `from`, `options`, `seed`, `look` and `changes` ([programs.md](programs.md)) say more about a house in less.
- **Generating places**: no general generator or system of rules for houses, rooms or towns was found in their modeling, geometry, scene and pack packages. Ours go further.
- **The engine itself**: it would mean WebGPU everywhere and three.js gone. Also NURBS, baked textures, skeletons, water, clouds, recorded frames of the card.
