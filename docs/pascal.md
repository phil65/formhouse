# What to take from Pascal Editor

Talked through with the owner on 2026-12-30; 1 to 4, 6 and the repairs are built, 5 and 8 are not. [Pascal Editor](https://github.com/pascalorg/editor) is an open-source 3D building editor (TypeScript,
three.js, MIT) that agents operate over MCP. Read at commit `db211a2a7d4bb5740cbec634e70ff523ad3922c8`; paths under "There" are in that repository. Only
read: nothing of it was run, and no finished houses were compared. We take ideas and write our own code; copied code would need its copyright notice.

**What it confirms.** Pascal, too, found that a strong model builds a richer house as one program than through tools called one at a time
(`wiki/architecture/agent-surfaces.md`), and a proposal there cuts its many tools to about a dozen (`DECISIONS.md`). Programs as the tool and one plain
file as the result stay.

| | Proposal | Gain | Effort |
| --- | --- | --- | --- |
| 1 | [Check the building](#1-check-the-building) | large | small to medium |
| 2 | [Ways that got blocked](#2-ways-that-got-blocked) | large | small |
| 3 | [Say what went with it](#3-say-what-went-with-it) | medium | small |
| 4 | [Stairs one can climb](#4-stairs-one-can-climb) | medium | small |
| 5 | [Move a wall, and what hangs on it](#5-move-a-wall-and-what-hangs-on-it) | large | medium |
| 6 | [A sentence for open wishes](#6-a-guide-for-open-wishes) | small | small |
| 7 | [Who made a step](#7-who-made-a-step): decided against | | |
| 8 | [Places on own pieces](#8-places-on-own-pieces) | large | medium |
| 9 | [Shapes and roofs](#9-shapes-and-roofs): the first round is built | medium | medium |

**Built:** 1 to 4, 6 and the repairs [found on the way](#found-on-the-way-to-repair). They are answers to the agent and change nothing in the format.

**Decided, and next:** 5 and 8.

## 1. Check the building

**There.** A graph of rooms, doors and stairs, walked from outside: no way in, a storey no stairs reach (told once, not for each of its rooms), a room
nobody gets into (`packages/core/src/agent-operations/reachability.ts`). A wall end that stops 3 to 25 cm short of another wall is a gap; less is a joint,
more is meant (`wall-joins.ts`, same folder).

**Here.** The checks know furniture well and the building hardly at all. Tried with the example house: without any door, without one outer wall, and with
the same room twice in one place, `checkHouse` says nothing.

**Proposal.** A new kind of warning, `plan`: no way into the house; a room without a way in; a storey without stairs; an edge of a room with neither a wall
nor another room; rooms on top of each other; wall ends that nearly meet, and walls that are almost, but not quite, in line (there: 0.5° to 6°,
`wall-joins.ts`).

**Mind.** False alarms. Rooms that share an edge without a wall are one open space: that edge is a way. Balconies, sheds and houses that are half finished
between two programs: each thing once, as a hint, and only what the last change made worse.

**Built** (`src/house/building-check.ts`). Every finding has a key, and `faultsAfter` tells those the house before did not have; `checkHouse` tells all. Rooms, doors, sides without a wall and stairs are a graph that is walked from outside; own pieces
that are named as stairs or a ladder, or reach up to the next floor, count as stairs. Several rooms with the same fault on one storey, or along one wall that is missing, are one line. Left alone: attics and small rooms at the top, shafts, rooms by themselves, galleries, sides where the
roof comes down to the floor, walls that bend in several pieces, and a shell without doors or things in it. How one gets into a flat isn't checked.

## 2. Ways that got blocked

**There.** Narrow passages, blocked openings, space beside a bed, each with the things that form the pinch
(`packages/core/src/spatial/usage-field/findings.ts`). Off by default, against thresholds of building codes.

**Here.** `Ways` (`src/house/ways.ts`) knows whether one still gets from door to door and to what one uses, but only rooms that furnish themselves ask it.

**Proposal.** Ask it after each program for the rooms that changed, and tell what is newly out of reach: "since wardrobe moved, one can't get to bed any
more". Our 52 cm, not the 90 cm of a building code.

**Mind.** Real rooms are tight: one line per room, a hint. Widths in centimetres only later. How long it takes in a large house is to be looked at.

**Built** (`src/house/blocked.ts`, `Ways.reach`). Each room in which a large thing or a wall changed is walked before and after, from all its doors, open sides and the stairs one comes by, and a line is told when a large thing or another door could be reached before. The thing in the way is named when it
is the only one without which all is well. Of own pieces only the parts at body height are in the way; chairs and other small things are not, nor what hangs from a ceiling. What is new and can't be reached itself is not told. Nor is what lies behind a door that is told to be blocked.

## 3. Say what went with it

**There.** A comparison with a checkpoint names what is gone, because edits kept losing windows and nobody noticed
(`packages/core/src/agent-operations/scene-measure.ts`).

**Here.** `removed east`, and not a word about the two windows and the door that were in it (`summarize` in `src/agent/script.ts`).

**Proposal.** "removed east, with window-2 and door-1". Only what the program did not name itself. No checkpoint needed: `run` has the house before and after.

**Built** (`goneWith` in `src/agent/script.ts`): the openings of a wall, what is on a roof, the rooms, things and cables of a floor. Six by name, then how many more.

## 4. Stairs one can climb

**There.** Risers, treads and headroom are measured, and layouts proposed that fit the space (`packages/core/src/systems/stair/stair-sizing.ts`).

**Here.** The number of steps comes from the height alone (`stepsOf` in `src/house/stairs.ts`): too short a run just gets steeper, without a word.

**Proposal.** A warning that has the fix in it: "treads of 8 cm, steep as a ladder: 2.75 m up need about 3.75 m, or winding stairs". Only where it is
absurd, for instance treads below 18 cm: old houses are steep, and a loft ladder is meant to be.

**Built** (`steepStairs` in `src/house/building-check.ts`), with 16 cm: the stairs that come along have 17 cm where a storey is 3.4 m high. Measured along the line one walks, also around corners. What is named a ladder or is narrower than 60 cm is one, and around a pole the limit is 10 cm.

## 5. Move a wall, and what hangs on it

**There.** Rooms, floors and ceilings follow the walls within the same edit (`wiki/architecture/space-detection.md`).

**Here.** A wall and the outline of a room are written separately. Moving an outer wall by a metre leaves gaps at both ends and the room as it was.

**Decided (owner, 2026-12-30): the format stays as it is.** Walls and outlines of rooms remain two plain lists, and what belongs together is found when
something moves: outlines run along the centre lines of walls, and walls that meet share the exact point, so the numbers say it. The other way, rooms that
follow from the walls over shared points, would rule out gaps but be a new format, with dividing lines nobody sees in open rooms.

**Built (2026-12-30)**, `src/house/move-wall.ts` on top of `src/house/walls.ts` (which walls meet, which outlines run along them): `moveWall(id or [ids], metres, {to, only})` in programs. It gives ops as `edit` takes them, so checks, undo and what stands on what go the usual way.

- **Comes along:** the ends of walls that join it, along their own direction; the corners of rooms on both sides; its openings and what hangs on it; the edge of a roof over it or beside it; terraces and paths that end at it; cables in it.
- **Furniture** (owner, 2026-12-30, "for now, need to experience it"): what stands directly against the wall, with its back to it, moves; the rest stays. What has its back to another wall stays with that one, unless the wall comes towards it. Stairs stay, they fit two storeys.
- **Which way:** an outer wall goes outwards; an inner one needs `to`, a side or the room it goes into.
- **Other storeys stay** and are told, with the call that moves them too. The roof goes with the uppermost wall under its edge.
- **Half of a long wall:** `only: "living"`. The rest becomes a wall of its own, with a short one across the step.
- **Not past another wall:** that would be another floor plan. It is refused, nothing changes, and the answer has the largest distance that works (found by trying).
- **What stands before a wall** (timber frames, shop fronts) comes along when it belongs to that wall and storey alone; one that reaches over several stays and is told.
- Tried on nine generated houses, most walls 0.4 m both ways: of 296 moves 44 were refused, nearly all for a door that would have no room, and none left a gap or changed the area of a storey by an inner wall.

**With it, on the same knowledge** (owner, 2026-12-30). Both only help while something is written; what is there stays as it is.

- **A room from a point:** `add("room", {name: "Kitchen", at: [3, 2]}, floor)` finds the outline from the walls around the point. Where they don't close it is refused and says which wall ends in the air. Open rooms without a wall between them still take an `outline`.
- **Small gaps close themselves:** a new wall that ends up to 25 cm short of another one is drawn to its middle, and the answer says so. There: 30 cm, `packages/core/src/agent-operations/author-scene.ts`.
- **Outlines along the faces of walls** go along their middles, else there is no floor in the doorways and one sees the ground there.

**The price.** A file can still contradict itself, when somebody sets the numbers of a wall directly. The [check of the building](#1-check-the-building) says
so; it can't be ruled out. "This room stays 4 m wide" can't be said in either way, and is not planned.

## 6. A guide for open wishes

**There.** Each request is split into what the person fixed and what is open; an open one owes pieces in six of eight layers: textiles, light, windows,
walls, floor, plants, objects, small furniture (`packages/core/src/agent-tools/design-brief.ts`). It is a gate there: without a brief no furniture.

**Here.** "Pick something nice" and "change only what was asked for" pull in opposite directions when the wish is open.

**Decided (owner, 2026-12-30): one sentence in the prompt**, no guide and no gate, and no series of trials for it: this is about the last few percent. A clear
wish gets exactly that; an open one is the agent's to design, with light, textiles, walls, plants and small things, and keeps what they have.

**Built**: under "How to work", in the place of "Change only what was asked for".

## 7. Who made a step

**Decided against (owner, 2026-12-30).** Pascal's commits have an author, and an agent's work is merged with what a person does meanwhile. Two who build on
one house at the same time are rare; it is either the agent or the person. So steps have no author, and a program that meets a change by the person is still
refused ("Run it again").

## 8. Places on own pieces

**There.** Each object knows the surfaces that things rest on (`packages/geometry-script/src/compile.ts`).

**Here.** A thing stands on another when its height is that of the other's top (`restsOn` in `src/house/place.ts`). Of what an own piece has below its top
nothing is known. Tried: a vase on the middle board of a shelf stays in the air when the shelf is moved, without a warning. In real houses this is more
frequent than things on top. A cushion on an own armchair lies on its back.

**Decided (owner, 2026-12-30): all of these, together.** The format may change now, while hardly anybody has houses in it.

**Built (2026-12-30)**, `src/house/rests.ts`: which surfaces a thing has (`restsOf`) and how high something is (`liftOf(house, object)`), which everything else
asks. The highest surface is the top and needs no name, copies are counted from the bottom up (`board 2`). When a board is gone, what stood on it goes to the
nearest one that is left. A thing whose base isn't there is a hint, not an error.

- **`rest: true` on a part**: things can stand on it. Its height and size are those of the part, also when the piece is stretched. `on: "shelf/middle"` in a
  place names it, as `wardrobe/door 1` does in films. Dragging finds the board under the pointer, what stands there moves along, and a seat is one, too:
  for figures that sit down. The rules for own pieces say it, and the standard pieces have it.
- **Without the word**: what stands exactly on a part moves along with its piece as well, so older pieces work. It is not offered as a place, for a guess takes
  the back of a chair for a board.
- **`stands: "shelf/middle"` in the thing itself**, or `"desk"` for the top of one: the height follows from the board, also when the shelf gets taller, and the
  agent reads where a thing stands. Only the height is relative: `position` stays that in the room, for the agent, checks and films read it as it is, and
  what stands on a thing is moved and turned along with it. A thing stands on exactly one other, unlike a wall, which belongs to several rooms.
- **`lift` stays** for what stands on nothing: pictures, wall shelves. A thing has one of the two, never both. Older houses open as before; what `restsOn`
  finds in them is filled in as `stands` once, where it is clear.

A file with these fields can't be read by versions before them. Older houses need nothing; whoever wants places on their pieces asks the agent once: "Go through my own furniture and
mark every board, seat and table top on which things can stand with `rest: true`. Change nothing else."

## 9. Shapes and roofs

**There.** Doors and windows are `rectangle`, `rounded` or `arch` (`packages/nodes/src/{door,window}`), a segment of a roof is one of seven types
(`packages/core/src/schema/nodes/roof-types.ts`), and pieces are cut by any solid, with a library (`packages/geometry-script/src/cut.ts`).

**Here, built 2026-12-30.** A few general words, no list of special cases:

- **Pieces**: `cut` takes any shape with an inside and cuts it with any other, in any direction, also with `keep: true` for what both have in common;
  `hull` is a skin of flat faces around points; `bevel` cuts edges off flat. How and why without a library: [forgeax.md](forgeax.md).
- **Openings**: `arch` (height of the arched top) and `round` (radius of the corners, up to a round window). One convex outline (`outlineOf` in
  `src/house/doors.ts`) makes the hole, frame, panes, leaf and shutters. Refused: garage doors, sliding panes, shutters beside round corners.
- **Roofs**: `mansard`, `gambrel` and `barrel`. They are planes like all others (`roofPlanes` in `src/house/roof.ts`), the lowest at each point, so walls, ceilings, skylights and
  solar panels under and on them came by themselves. A steep roof comes only 0.25 m down over its walls, whatever its `overhang`.

**Left, each a round of its own:**

- **Curved walls.** A wall is a line between two points everywhere: rooms, openings, checks, plan. A round tower with a cone on it waits for them.
- **Roofs at an angle to the axes.** `rect` and all that asks whether a point is under a roof are along x and y.
- **Dormers**, see below.
- Openings with dents (a clover leaf, a keyhole): the outline has to be convex.

**Proposal for dormers.** A `RoofItem` of type `dormer`: `position` and `size` as a skylight has them, `height` of its front, `roof`: "gable", "shed" or
"flat", and a window as openings have it. Nothing new has to be cut for it, if one function turns it into what the builder knows already:

- a small roof whose `rect` goes from its front to where it disappears in the slope, found as `joinRoofs` finds it for the wing of an L-shaped house. Of
  two roofs the higher one counts at each point (`roofAt`, `topHeight`), and slopes are cut where another roof is above them (`swallowed`): so the main
  slope opens, and the ceiling of the room below goes up into the dormer;
- three short walls on the slope, the front with the window.

To be thought through: the flat ceiling below (`slabs.ts` goes through the roofs one by one), the inner sides of its cheeks, the picture of a floor cut
open, and whether films and checks see its window as an opening. Medium effort, and the one with the largest gain for how a house looks.

## Found on the way, to repair

Both are done.

- The prompt said "the original house is kept" to every agent, also where the host has taken `restore_original` out. Now it only says that every change can be taken back.
- Two windows: the program compared the house, then the store loaded what the other window had saved and wrote over it (`#step` in `src/house/store.ts`).
  `commit` takes the house it was made from as `from`, looks for news first, and throws when it is another one by now: the agent runs its program again.

## Smaller, for later

- `write_furniture` with find and replace for large pieces, in the place of the whole program. Goes with [one tool for the library](ideas.md#one-tool-for-the-library-as-programs-2026-12-29).
- A picture from the free corner of a room that sees the most of it: `look` takes a room as a place already, but not the best corner.
- A hint when something that hangs on a wall faces it.
- A photo beside the picture of the same place, to compare: `view_scene` there returns both. Part of [what an agent gets to see](ideas.md#what-an-agent-gets-to-see-2026-12-30).
- Walls and rooms rebuilt from a plan that remember which measures were guessed.
- One saved house per release that added fields, and a test that opens them all.
- Inside, a thin bright line shows in some corners of two outer walls: probably the sun through the joint, not looked into yet.

## Not to take

- **Free three.js as furniture**: more freedom of shape, but the result is a mesh that nobody can change part by part. A shape that is missing is better added
  to our parts, as `wheel` and `repeat` were.
- **The gate before furnishing**, building codes, wall layers, foundations, units: for architects.
- **A tool for each thing**: they are on their way out of it.
- **Plugins as trusted code**: our pieces, rooms and styles are files that run in a sandbox, and an agent can write one during a chat.
