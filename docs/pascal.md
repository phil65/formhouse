# What to take from Pascal Editor

Proposals, not decided and not built (2026-12-30). [Pascal Editor](https://github.com/pascalorg/editor) is an open-source 3D building editor (TypeScript,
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
| 6 | [A guide for open wishes](#6-a-guide-for-open-wishes) | uncertain, to be tried | small |
| 7 | [Who made a step](#7-who-made-a-step) | medium | small |

**First, without much to decide:** 1 to 4 and the repairs [found on the way](#found-on-the-way-to-repair). They are answers to the agent and change nothing in
the format.

**To talk about before:** how far a wall takes things along (5: also roofs, furniture?), whether open wishes need a guide at all (6: try first), and what
`undo` does when the person's own steps are in between (7).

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

## 2. Ways that got blocked

**There.** Narrow passages, blocked openings, space beside a bed, each with the things that form the pinch
(`packages/core/src/spatial/usage-field/findings.ts`). Off by default, against thresholds of building codes.

**Here.** `Ways` (`src/house/ways.ts`) knows whether one still gets from door to door and to what one uses, but only rooms that furnish themselves ask it.

**Proposal.** Ask it after each program for the rooms that changed, and tell what is newly out of reach: "since wardrobe moved, one can't get to bed any
more". Our 52 cm, not the 90 cm of a building code.

**Mind.** Real rooms are tight: one line per room, a hint. Widths in centimetres only later. How long it takes in a large house is to be looked at.

## 3. Say what went with it

**There.** A comparison with a checkpoint names what is gone, because edits kept losing windows and nobody noticed
(`packages/core/src/agent-operations/scene-measure.ts`).

**Here.** `removed east`, and not a word about the two windows and the door that were in it (`summarize` in `src/agent/script.ts`).

**Proposal.** "removed east, with window-2 and door-1". Only what the program did not name itself. No checkpoint needed: `run` has the house before and after.

## 4. Stairs one can climb

**There.** Risers, treads and headroom are measured, and layouts proposed that fit the space (`packages/core/src/systems/stair/stair-sizing.ts`).

**Here.** The number of steps comes from the height alone (`stepsOf` in `src/house/stairs.ts`): too short a run just gets steeper, without a word.

**Proposal.** A warning that has the fix in it: "treads of 8 cm, steep as a ladder: 2.75 m up need about 3.75 m, or winding stairs". Only where it is
absurd, for instance treads below 18 cm: old houses are steep, and a loft ladder is meant to be.

## 5. Move a wall, and what hangs on it

**There.** Rooms, floors and ceilings follow the walls within the same edit (`wiki/architecture/space-detection.md`).

**Here.** A wall and the outline of a room are written separately. Moving an outer wall by a metre leaves gaps at both ends and the room as it was.

**Proposal.** A function in programs, `moveWall(id, metres)`: it takes along the ends of the walls that join it and the corners of rooms on its line, and says
what it moved and what stayed (roofs, furniture). "Make the living room a metre wider" is then one line. The file stays as it is.

**Mind.** Not the whole machinery that keeps both in step at all times: it is a large part of Pascal's complexity.

## 6. A guide for open wishes

**There.** Each request is split into what the person fixed and what is open; an open one owes pieces in six of eight layers: textiles, light, windows,
walls, floor, plants, objects, small furniture (`packages/core/src/agent-tools/design-brief.ts`). It is a gate there: without a brief no furniture.

**Proposal.** The thought, not the gate: a short guide `rooms` with contrasting examples. "Put a bed in here" leaves the rest alone; "make this a cosy guest
room" invites curtains, a rug, two lamps and somewhere to put a bag.

**Mind.** Nobody has shown that it helps. Try it with a handful of fixed wishes before it costs a line in the prompt.

## 7. Who made a step

**There.** A commit has an author (`packages/core/src/store/history-control.ts`).

**Here.** The agent's `undo` takes back whatever is on top, also what the person did in between (`src/agent/tools.ts`).

**Proposal.** Steps know whether an agent made them. `undo` stops before one of the person and says so, unless told otherwise. Hosts can take back a whole
wish with it.

## Found on the way, to repair

- The prompt says "the original house is kept" to every agent, also where the host has taken `restore_original` out.
- A program that meets a change by the person is refused ("Run it again"), and the model sends all of it once more. It could run again by itself on the new
  house, once, and say what the person changed.
- Two windows: the program compares the house, then the store loads what the other window has saved and writes over it (`#step` in `src/house/store.ts`).
  `commit` should know which house it was made from.

## Smaller, for later

- `write_furniture` with find and replace for large pieces, in the place of the whole program. Goes with [one tool for the library](ideas.md#one-tool-for-the-library-as-programs-2026-12-29).
- Doors and windows with an arch.
- **Places on own pieces**: a book on the middle shelf, a cushion on the seat and not on the backrest. Pascal has the resting surfaces of each object
  (`packages/geometry-script/src/compile.ts`); here only some things of the catalog know theirs, own pieces count up to their top. A piece would name its
  boards or seat itself, for guessing them from the parts takes a backrest for a shelf. A field in the format, so to be talked about.
- A picture from the free corner of a room that sees the most of it: `look` takes a room as a place already, but not the best corner.
- A hint when something that hangs on a wall faces it.
- Walls and rooms rebuilt from a plan that remember which measures were guessed.
- One saved house per release that added fields, and a test that opens them all.

## Not to take

- **Free three.js as furniture**: more freedom of shape, but the result is a mesh that nobody can change part by part. A shape that is missing is better added
  to our parts, as `wheel` and `repeat` were.
- **The gate before furnishing**, building codes, wall layers, foundations, units: for architects.
- **A tool for each thing**: they are on their way out of it.
- **Plugins as trusted code**: our pieces, rooms and styles are files that run in a sandbox, and an agent can write one during a chat.
