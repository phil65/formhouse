# What is, what happens, and what it looks like

How houses and places go together with films, people and whatever else moves. A design of 2026-12-30: what is built already and what is not
is said at each point, and the scene [below](#anna-comes-home) is there to test it.

## In short

- formhouse says **what is there**. It knows no time.
- A thing also says **what it can do**: a door opens, a lamp is on or off, somebody sits on a sofa.
- A **timeline** says what happens when: an id, one of these abilities, a second, a value. It knows no doors.
- A **stage** joins them and draws the picture of a second. It belongs to a host, not here.

It is not a game engine: nothing goes on from picture to picture, there are no components, no editor for scenes and no physics.
three.js draws. What is worth having is things that know what they can do.

## The one rule

**The picture depends on the second alone**, never on the pictures before it. So one can jump to any second, an agent looks at a single still, frames may
be drawn in any order, and a video shows what the preview showed.

- What needs its own past (a walk, a pendulum, a splash) is worked out once for its whole length and then looked up. Physics would go in the same way:
  simulate once, keep the motion, play it.
- Chance comes from a seed.
- What saves work may be a little late in a live view, but not in a video. **Not yet so:** a film draws its shadows anew at most every 1/15 s and the light
  of the sky every 0.12 s, whoever asks.

## Two models, and a thin layer between them

| | What is there | What happens |
| --- | --- | --- |
| Question | What is it, where, how large? | What changes, when, how far? |
| Contents | walls, openings, rooms, things, with sizes and meaning | id, ability, second, value, easing |
| Time | none | nothing else |
| Its checks | does the door hit the wardrobe? is there a way through the room? | do two entries say different things for the same second? |
| Written by | a person, an agent, a program with options and a seed | an agent, a person, or a plan (below) |
| Lives in | the house file, the scenery file | a film, the script of a stage |

Neither is written into the other. A house file has no keys and no seconds. A timeline has no shapes and no positions of doors: only ids. So a house can be
made again in another style and the film still fits, as long as the ids stay.

**What a thing can do** lies between them. It is worked out from the house and never stored, as numbers with a fixed meaning:

| Ability | Value | Who has it | State |
| --- | --- | --- | --- |
| `open` | 0 shut to 1 wide open | doors, garage doors, drawers, lids: whatever has a leaf or a `joint` | built (`leafOf`, `leavesIn`) |
| how far it can open | 0 to 1 | the same | built (`reach`) |
| `on` | off or on | lamps, what needs power | built in films |
| a place to stand | point, storey, direction | doors, things, rooms, zones | built (`standFor`) |
| a place to sit | point, height, direction | chairs, sofas, beds, benches | **missing** |
| a way there | points with their storey, and the doors it goes through | a house, a place | **missing**; `step` and `Ways` have most of what it takes |

## A door, from the file to the picture

1. **The file**: `{ "id": "front", "type": "door", "at": 2, "width": 0.9, "hinge": "left", … }`. A door in every sense: checks, plans and rooms use that.
2. **What it can do**: formhouse works out its hinge, to which side it opens and how far it can before it meets something. It offers `open`.
3. **The timeline**: `front`, `open`, from 0 to 1, seconds 2 to 3.
4. **At second 2.5** that gives 0.5. Whoever works that out doesn't know that it is a door.
5. **formhouse again** makes an angle of 0.5: `leaf.open(0.5)`. For a glass door it is a slide to the side, for a garage door the way up under the ceiling.

So the timeline has one word for all of them, and what is new about a new kind of door stays here.

## Anna comes home

"In the evening Anna comes home, sits down on the sofa and turns on the lamp." Here the meaning is needed, because somebody has to know that there is a
door in the way. It is needed **once, while planning**:

1. **The question**: a way from the garden path to `sofa`, for somebody who sits down there.
2. **The house answers** in plain data: these points, on this storey; through `front` after 3.2 m; around the table; a seat at 0.45 m that looks north.
3. **The host makes entries of it** with the pace of its figure: `front` opens just before she is there and shuts behind her; Anna goes, turns, sits;
   `lamp` is `on` when her hand is there.
4. **Playing it** knows only numbers again.

A house knows no people and a figure knows no houses; neither imports the other. The host joins them, and the answer in step 2 is all that goes across. The same
question serves an animal, a camera that walks through a house, and residents of a place who all have a home and a day of their own.

What this needs here, in this order:

1. **Ways through a house** ([ideas](ideas.md#a-film-that-is-not-the-houses-what-a-stage-needs-from-here-2026-12-28)): rooms joined by their doors and stairs, then each room around what
   stands in it. The checks of the building ([pascal.md](pascal.md#1-check-the-building)) ask the same map: no way in, a room nobody gets into. So it is one
   module, built once, and routes and checks are two uses of it.
   Planned (2026-12-30), and waiting for the check of the building: a new file `src/house/route.ts`. The way itself is searched on a grid of 10 cm for each storey, joined at the stairs, so sides without a wall, terraces and the garden need
   nothing of their own. The grid and its rules (half a person 0.26 m, over what is below 0.25 m, under what is above 1.9 m, chairs are put aside) come out of `Ways` in `src/house/ways.ts`, and a test holds both to the same answer: a way never goes where the check says it is
   blocked. The map of rooms only says why there is no way ("nobody gets into bath"). The answer: points with their storey, and the doors it goes through. Until there are seats it ends where `standFor` says.
2. **Places to sit.** For the types of the catalog the height of the seat is known (`restHeight`). A piece from a file is only parts, so its
   whole height counts, up to the top of its back. The program knows it and should say so. Decided as part of
   [places on own pieces](pascal.md#8-places-on-own-pieces), not a second thing beside it.
3. **Evening in a place**: lit windows, as a single house has them.

The scene is the test of this table. What it needs and doesn't find here is missing; what it never asks for was not worth it.

## Cameras

There are two today: the film of a house ([README](../README.md#a-film-of-it)), as data that names ids of the house, and what a host's stage has. Both have paths, circles, easing and dissolves.

- **To share**: what is only numbers over time, so easing, the curve through points, dissolves, a hand that holds the camera. No three.js, no house.
- **To stay here**: the words of a film that only a house understands (`focus: kitchen`, `from: south`), and its checks: through a wall, against a shut door, into a roof.
- **How**: the film keeps its format and is translated into the shared timeline. Old films have to look the same. **Open**: whether all of a film fits, above all
  `follow`, doors that open for the camera by themselves, and things that go along with others.

Until then `film()` stays as it is and doesn't grow: people, animals and weather are the stage's.

## Order

1. Anna comes home, on a stage that is there already.
2. The shared part, a package of its own, once a second host needs it. Not before: one scene tells what it has to be able to do.
3. A file for what happens ("Anna comes home at six"), once several scenes have shown which words it takes.
4. Residents: a place full of them, from a seed, as its houses are.

## How to decide where something goes

- Does it make sense without a clock? Then it is what is there, and belongs here.
- Is it an id, a second and a number? Then it is what happens.
- Does it need both, such as "around the table to the sofa"? Then it is a question to the house that is answered in plain data, before anything plays.
- Is it about light, weather, a lens or a figure? Then it is the stage's.
