# What to take from ForgeAX

Designs, not decided and not built (2026-12-29), but for [things that open](#1-things-that-open) and [cuts in parts](#3-cuts-in-parts), which are. [ForgeAX Engine](https://github.com/ForgeAX/forgeax-engine) is a TypeScript engine for games
that agents build: WebGPU, a core of its own in Rust, entities with components. This file says what is worth taking for houses and how it would
go in here, so that nobody has to clone it again (some 390 MB with history of one commit).

Read at commit `0ae96de42d466efc00024b0ac44f48a16266c824`; all links below lead to it. Only read: nothing of it was run, and no cost given here is
measured. Its licence is Apache-2.0, ours MIT: ideas and formulas are free, **copied code** would need its licence and notice beside it. So write our own.

| | Idea | Gain | Effort | Format changes |
| --- | --- | --- | --- | --- |
| 1 | [Things that open](#1-things-that-open) and what is in their way: built | large | large, in five steps | yes, optional fields |
| 2 | [Ambient occlusion](#2-ambient-occlusion) | large, on every picture | medium | no |
| 3 | [Cuts in parts](#3-cuts-in-parts): built | medium | small, then medium | yes, one optional field |
| 4 | [Numbers with a picture](#4-numbers-with-a-picture) | medium | small | no |
| 5 | [Trees](#5-trees) | medium, for sceneries | medium | no |
| 6 | [A piece next to its photo](#6-a-piece-next-to-its-photo) | uncertain | medium | no |
| 7 | [Blind comparisons](#7-blind-comparisons) | tells whether the rest helps | small, each run costs tokens | no |

Order of what is left: 2, then 4.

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

**Here, before.** Doors of rooms moved, but nothing checked what stands in their way. Furniture was rigid.

**Built** (1a to 1e). How to write it is in [props.md](props.md#doors-drawers-lids) and in the guide `joints` (`src/agent/joints.ts`).

- **Format:** the joint stands at the part, and all parts of one door say the same one:

  ```json
  { "type": "custom",
    "parts": [
      { "name": "body", "shape": "box", "size": [1, 0.5, 2] },
      { "name": "leaf", "shape": "box", "size": [0.5, 0.02, 1.8], "at": [-0.25, -0.26, 0.1],
        "joint": { "name": "left door", "at": [-0.5, -0.27, 0], "turn": -100 } },
      { "name": "front", "shape": "box", "size": [0.4, 0.02, 0.3], "at": [0.25, -0.26, 0.1],
        "joint": { "name": "drawer", "by": [0, -0.35, 0] } }
    ],
    "open": ["left door"] }
  ```

  In the piece's own frame. `at` is a point on the hinge line, `axis` is `z` when not said, `turn` in degrees, `by` in metres. `open` is `true` or a list of names.
- **Building:** `Kit.hang` (`src/build/objects/kit.ts`) puts what follows into a group with `userData.joint`. A `size` stretches the shapes and the joint first (`stretchedJoint`) and the group is
  turned after that, so nothing shears. What is cut into a part goes into the same group. Sceneries build everything shut and in one piece.
- **`src/house/joints.ts`** knows the joints of a thing, **`src/house/fronts.ts`** those of the catalog's wardrobe, dresser, stove and fridge. Their builders (`src/build/objects/cupboards.ts`)
  read the same table, a test compares the picture with the check. All four have an inside, as have the standard pieces `wardrobe` and `dresser`.
- **The check** is `src/house/swing.ts`, its leaves come from `src/house/leaf.ts`: steps of 3 cm at the outermost corner, against what is near. Contact that is there when shut doesn't count.
  `opensTo` and `HouseLeaf.reach` give how far something opens. A leaf that turns into its own piece is told with the `turn` to write.
- **Furnishing** (`furnish.ts`) leaves the swing of doors free, those of rooms and those of furniture.
- **Films** open `wardrobe` or `wardrobe/left door`.

**Other than designed:**

- No table `joints` with names in the parts. Parts go alone in many places (moved, copied, put on another piece, matched by name), and a table would have to follow each time. So there is no joint without
  a part, no part with an unknown joint and no `joint()` beside `part()`; two parts that disagree about one door are an error instead.
- No `kind`: `by` makes a slide, `at` and `turn` a hinge.
- `open` with an unknown name is a warning, not an error: a thing whose size or recipe changes may have fewer doors.
- Doors of rooms are told below 50° and not below 70°: at 70° one in eleven doors of the sceneries was told, most of which one gets through well. Furniture as designed: 70°, or 60 % of a drawer.
- One warning for each thing in the way with all the doors it stops, not one per door. Chairs, animals and flat things don't count: one moves the chair.

**Left:**

- Two leaves against each other, both moving: a room's door against the door of a wardrobe.
- Nightstand, desk, kitchen units and washer of the catalog are still shut for good.
- Chains, closed loops and gears: left out on purpose.
- More than 24 doors or drawers in one thing of the catalog are drawn and don't open.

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
- What is cut and what cuts are the shapes with an inside (`SOLID` in `src/house/solids.ts`): box, cylinder, cone, sphere, turned, outline, body, hull, with `round`, `bevel` and `top`, in any direction, up to 60 in a part, also over each other and over the edge.
  `keep: true` turns one round: what both have in common stays.
- **Not split into boxes, and without a library** (`src/house/carve.ts`; until 2026-12-30 it knew only boxes, cut along one axis). A solid is its closed skin of flat faces. Each face of the part keeps what is outside of all cutters, each face of a cutter what
  is inside of the part, turned round. A face is held against the planes of the other one, of one with dents against a tree of planes. Then corners are put into the edges on which others end, so that the mesh is closed. It is one geometry, the texture runs on.
- **Why no library.** `manifold-3d` 4.0.0 guarantees closed results, but it is WebAssembly that starts asynchronously and asks where its file lies (`import.meta.url`), which a package that its hosts bundle again must not do; checking and building a house would have
  to wait for it. `three-bvh-csg` 0.0.19 needs three.js, which `src/house` doesn't have, so the check could not say what the picture shows, and it promises no closed results. Our 450 lines need neither, and what is tried at random (`V(A − B) + V(A ∩ B) = V(A)`) comes out closed.
- `src/house/cuts.ts` says what is wrong: a cut that takes nothing away (with the gap), all of it gone, more than 6000 faces. The check and the picture use the same result, which is kept for the last 200.
- A skin thinner than 0.2 mm is not left standing: files are rounded to 0.1 mm, and a flush cut in a piece that is turned on another has to stay flush.
- `partBoxes` and what is in the way (`filled.ts`) stay the whole part, but for `keep`: a thing that is put on it stands on top, also over the hole. The guide says so.

**Left:**

- Things that stand in a niche by themselves: `{ on: id }` would have to know its floor. For now they are parts of the same piece.
- Tubes, rings, sheets and roofs: a tube crosses itself in tight corners, a sheet is thin. A body takes some 100 ms at its first cut, for it has more than 1000 faces.
- `inset` and `shell`.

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
  of the walker, step and slope. In a house squares of 10 cm do (`findWay`, `src/house/route.ts`). Worth having from theirs: different answers for "no floor near that point" and "no way there".
- **Errors that carry the way out**: a shell too thick says which thickness would do, a cut that misses says how far off it is. We do that in many places; joints and cuts should from the start.
- **What a game may change alone** ([principles](https://github.com/ForgeAX/forgeax-engine/blob/0ae96de42d466efc00024b0ac44f48a16266c824/PRINCIPLES.md)): can one thing be replaced and all else kept? A good question for looks and styles.

## Looked at and left

- **Their model of objects** (entities, parents, prefabs with overrides, assets with GUIDs): `from`, `options`, `seed`, `look` and `changes` ([programs.md](programs.md)) say more about a house in less.
- **Generating places**: no general generator or system of rules for houses, rooms or towns was found in their modeling, geometry, scene and pack packages. Ours go further.
- **The engine itself**: it would mean WebGPU everywhere and three.js gone. Also NURBS, baked textures, skeletons, water, clouds, recorded frames of the card.
