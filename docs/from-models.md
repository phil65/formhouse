# From a finished model to a piece

Somebody has `.glb` files of furniture, and wants them as formhouse has its own: small `*.prop.ts` files with parts, colors, doors that open and [options](props.md#the-file) that a person can change. `scripts/from-glb.ts` does most of it without an agent, and says
of which it can't. It is a tool of this repository, not of the package.

```bash
bun scripts/from-glb.ts all models/ --about about.json --credit "Whose models, their license" -o out/pieces
```

It takes some 30 s and a quarter of a cent for each, four at once. In `out/pieces` there is a page with pictures (`index.html`), a table, and a folder for each: the program, the pictures, `result.json`, and `agent.md` where somebody has to go on.
`about.json` has what is said of each model by the name of its file, a text or fields with texts; without it the name has to do. What takes longest and what the models answered is kept, as long as the model and the steps that take it apart stay the same: a second run costs nothing, and one that was stopped goes on. `--turn` and `--scale` count for the whole folder. One that takes more than five minutes is left to somebody.
`OPENROUTER_API_KEY` is needed for new answers. The texts and pictures of the models go to OpenRouter and to who runs the decision model: only for models that may be shown.

## What it does

1. **Takes the model apart** where nothing connects it (`mesh.ts`), and tries simple shapes on each piece (`fit.ts`):
   boxes, tapered or tilted bars and boards along their principal axes, turned and hollow/open round shapes (lampshades,
   bowls), closed loops (piping, hoops), and doubly-curved `sheet` shells. One that nothing fits is cut further
   (`split.ts`): into boxes between its flat faces (a frame, an open box), into slabs along an axis (a shaker door with
   its panel, an octagon on legs, a tray), or by clipping triangles along planes where piece count or cross-section
   jumps (a single-skin stool or chair frame), judging splits only by their visible surfaces while rejecting splits that
   disconnect parts or leave poorly fitting scraps. Visible grooves, panel seams, tabletop joints, and upholstery
   channels are detected on fitted faces (`grooves.ts`) and written either as thin `box` `cut`s (kept inside the same
   door or board, compacted with `Array.from` when evenly spaced) or as side-by-side rounded `repeat` ribs when
   channels wrap continuously around an extruded cushion. What then still stands out on a flat face is a part of its own
   (a handle that is one skin with its door).
   The color of a part is that of its texture at its own places, and so is whether it is metal (`texture.ts`). Screws
   and what nobody sees are left out, while small visible end-caps and finials on top are kept.
2. **Asks what the parts are** (`names.ts`): a decision model that sees gets the model, and each kind of part in red with its size and place, and picks from the lists in `furniture.ts`: what kind of furniture, which style, what each part is and what it is made of. Parts that are alike get one answer. What it wasn't sure about and what contradicts itself is kept as it is, and noted.
3. **Writes the program** from fixed rules: drawers slide and doors swing, with their handles and what sits on them, away from the side with the handle; flush doors or drawers meeting on one plane get a small `bevel` so their seam stays visible; a solid block behind them becomes boards around a room, and a drawer gets a box (`fronts.ts`, `leaves.ts`). What repeats is a loop, a `repeat` or a `mirror` (`rows.ts`).
   Boards get longer and not thicker, legs stay at the corners, a handle stays where it is on its door, `sheet` lines,
   touching `repeat` ribs, leaning or slightly tilted flat outlines, and inner/groove `cut`s follow their part, and a
   lamp's head moves as one piece with its height (`stretch.ts`). Options are
   `width`, `depth` and `height` as far as they make sense for the kind (`furniture.ts`), the number of drawers or boards
   where they are alike, and up to four colors.
4. **Tries every option at both ends** (`tried.ts`) with the checks each piece has: nothing in the air, nothing through each other, as wide as it says. One that fails is left out, and why is noted.
5. **Judges** (`gate.ts`): `good`, `look again` or `for an agent`, each with why. The model that sees gets the furniture and the piece, in color and in one light gray from four sides, and says whether one would offer it to somebody who furnishes a room and never sees the original. Lost buttons and seams are fine, holes and crude lumps are not. Other colors, options that fall apart and what the checks find keep a piece from `good`; what is missing, straight or closed and the numbers of `compare` only say why. A question without a proper answer stops the piece: it is never `good` by silence.

## How good that is

Forty models of [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html), (c) Amazon.com, CC BY 4.0. It was built with the first twenty, mostly of boards. The second twenty were chosen before anybody saw what came of them: also lamps, stools, a mirror, sofas, office chairs.

| | First 20 | Second 20, first run | after what they showed was fixed |
| --- | --- | --- | --- |
| `good`, `look again`, `for an agent` | 16, 3, 1 | **5, 10, 5** | 6, 10, 4 |
| Verdicts that a person who looked would not give | 1, too strict | 4: 3 too strict, 1 too mild | 3, too strict |
| At most 1 mm off on average | 18 | 9 | 10 |
| Pieces with doors or drawers that open | 9, with 32 of them | 3, with 14 | 4, with 16 |
| Options for sizes and numbers, each | 2.2 | 1.4 | 1.5 |

The person was the agent (Claude) that wrote this, so take the row with some salt. The middle column is what to expect of models nobody has tuned for. What was fixed after it helps all: round things stay round when they get wider, a drawer that is one piece with its box opens, caps below legs stay, more flaps are only offered where all are alike.

All 40 kinds of furniture were named right, and nearly all parts of the first twenty; I did not go through those of the second. A piece costs 0.0023 dollars and 20 to 35 s of a busy laptop, 12 s with four at once; most of that is fitting shapes.

What goes wrong, the most frequent first:

1. **Soft and curved things**: sculpted cushions, button tufting, the sweep of a scrolled arm, a bent foot. Doubly-curved `sheet` shells bring molded chairs closer, and evenly spaced channels (`grooves.ts`) now appear on backrests and ribbed futons, yet deeply tufted or organic multi-lobe upholstery still needs an agent (below).
2. **Details in a flat face**: straight grooves across doors, panel seams, inlaid tabletop borders, and center table joints are now detected as `box` `cut`s (and flush adjacent doors receive a small `bevel`). Small recessed handle cutouts (an oval slot in a rail, a shallow partial finger pull) still remain.
3. **Thin sheet in one skin** and **open shades**: triangle-plane slicing now separates pressed-metal stools and single-skin chair frames into legs and seat, and open lampshades fit as hollow bodies or cut cylinders; fine stamped slots, embossings, and compound metal bends still miss.
4. **Options** that are left out: slanted outlines or tilted compound parts still can't stretch in every direction, or a rail loses its hold at the end of a size (a lamp's head now moves as one piece with `height`). The notes in `agent.md` say which part it was.
5. **Colors**: a mirror of formhouse is brighter than a gray one in the file, and the gate finds that the colors differ.

A line at the top of each program says whose shape it is. `meta` has no field for that.

## Whom the gate goes by

At first it asked whether a piece is the same as its model. Then a model that sees and reasons (Claude Sonnet) looked at 80 pieces without knowing the verdicts, in the place of somebody who furnishes a room: `take`, `small` flaw or `no`. It would have taken 19 of 30 that were `look again`, and no limit of the old questions told those from the others. So the question is now the one that Sonnet was asked. Its limit was set with 60 pieces and tried with 20 that nobody had tuned for.

| `good`, and what Sonnet said of them | 60 known | 20 unknown |
| --- | --- | --- |
| Is it the same? | 35: 33 take, 2 small, 0 no | 6: 6, 0, 0 |
| Would one offer it? | 37: 37, 0, 0 | 11: 10, 1, 0 |

Sonnet would take 47 and 13 of them. No person has looked at the 80 yet; where one sees it otherwise, their word counts. The verdicts further up are of the old question.

## For one model, with an agent

What is left needs somebody who can look, measure and compare. These are the tools for that:

```bash
bun scripts/from-glb.ts measure chair.glb --draft chair.prop.ts    # what it is made of, and a first program that asks nobody
bun scripts/from-glb.ts look chair.glb chair.prop.ts -o chair.png  # both from the same sides
bun scripts/from-glb.ts compare chair.glb chair.prop.ts            # how far they are from each other
```

`--turn 180` is for a file whose front is behind, `--scale 0.01` for one in centimetres.

1. **`measure`** says which kinds of parts there are, how many of each, where, and how many millimetres the best three shapes are off, on average and at the worst place. `--draft` writes them as a program, without names and with fewer options than `all` finds.
2. **`look`** draws the model above and the piece below, from the front, the right, above and two corners, at one scale. It needs no graphics card and no page.
3. **`compare`** gives the mean distance of the two surfaces, both ways, where they are farthest apart and which part is there, and how much of their outlines from the front, the side and above they share. Only what one can see counts.
4. What is off is looked at with **`measure --shape 18 --cut z=0.42`**: the lines of a cut through one shape, with few corners, ready for an `outline`, for `sections` or for the `lines` of a sheet.
5. Change the program, and go back to 3. **Stop** when the mean no longer falls. A change after which it rises is taken back.

`turn`, small parts that are left out, and the names of the parts are worth a look before the first change. `agent.md` of a piece that `all` has made has the numbers and the places already: keep the names, joints and options that are right.

## How far an agent gets

Tried before there was `all`, with drafts of an earlier version. Four models, refined by an agent (Claude) with these commands and nothing else. The shelf is made for the test; the others are samples of the Khronos Group: SheenChair (CC0), ChairDamaskPurplegold and GlamVelvetSofa (both CC BY 4.0, © Wayfair, by Eric Chadwick).

| | Shelf | ChairDamaskPurplegold | SheenChair | GlamVelvetSofa |
| --- | --- | --- | --- | --- |
| Model | 96 triangles | 10,000 triangles, 2.0 MB | 39,900, 4.1 MB | 4,200, 3.1 MB |
| Draft, mean off | 0.0 mm | 6.5 mm | 6.6 mm | 47.0 mm |
| after each round | 0.0 | 3.8, 3.3, 3.9 (taken back) | 3.3 | 9.9, 8.5, 7.3, 6.7 |
| 95 % within, before and after | 0, 0 mm | 24, 9 mm | 25, 9 mm | 217, 20 mm |
| Outlines from front, side, above | 100, 100, 100 % | 97, 96, 98 % | 97, 95, 98 % | 98, 97, 97 % |
| Parts, before and after | 3, 3 | 12, 11 | 12, 11 | 19, 22 |
| Letters, before and after | 1,137, 1,423 | 4,306, 3,969 | 4,203, 3,969 | 5,272, 3,278 |

- **What is made of boards and rods comes out by itself.** The shelf is exact, and its only round adds `height` and `boards` as options. Legs and rails of the chairs are within 1 mm in the draft.
- **Upholstery needs an agent.** The draft has a cushion that bends in one direction only. What brought both chairs to 3 mm is a trick no fit would find: a bent sheet with a thick tube around its edge.
- **The second chair cost no round**: it has the shape of the first, so the program was taken over with other colors.
- **The sofa is one connected skin**, seat and back in one. There the draft is of no use but for the legs. With cuts at some heights one sees the kidney of the seat and the line of the back, and one round makes it a sofa.
- **What is lost**: seams, buttons and tufts, the pattern of a cloth (a color takes its place), screws. Where a sheet meets its tube there is a fine line.

## Before it runs over thousands

- **Rights**: a model that somebody may put into their house is not one whose rebuilt shape they may hand on. No name of a maker gets into a program but in the line that names the source.
- A front that isn't in front, and two things in one file: none of the forty had these, and nothing looks for them. Refused with what to do: what isn't in metres (larger than 10 m or smaller than 3 cm), files packed with Draco or meshopt, strips, fans, instances and whatever else [a model in a house](models.md) can't have either.
- **Glass** hides what is behind it: a refrigerator with a glass door has 348 of 379 shapes that "nobody sees".
- Many models of one maker are the same piece in other colors or sizes. They should be one program with options; nothing here looks for that yet.
