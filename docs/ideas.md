# Ideas

Not decided and not promised. An idea that gets built moves to the README or to a design of its own in this folder.

## Things that are meant to be that way (2026-12-28)

A house that someone built with care still has warnings, and they are about things that are meant to be that way. Since
0.6.1 plants in each other, flights of stairs and what stands in the opening of the stairs no longer count. What is left
in a large house is of these kinds:

- a flat `stairs` object that is only there to cut an opening into the ceiling (a void over a room): doors "blocked" by
  it, a flight that is "too low";
- parts of a hand-built staircase (`custom`): outside every room, over the opening, in a wall;
- plants built as `custom` that stand in a bush;
- roof beams, a railing, the cable of a lamp that hangs from a high ceiling, a shutter in front of a glass door;
- something that is built a few centimetres into a wall on purpose.

Decided so far: the warnings are help for the agent, not a list for the person to clear, and the prompt says they are
only hints. No list of accepted warnings on a thing: such a list says nothing about the thing, and
the next change brings the warning back under another name. False alarms are fixed where they come from.

The idea: the house says what a thing is, and the checks follow from that.

- **Takes no room**: a field on an object (a name is open: `solid: false`, `room: false`) for what is in nobody's way: a
  void, a cable, a beam under the roof, decoration. Nothing is checked against it, and it is checked against nothing but
  "inside the house".
- **Behaves like**: a `custom` piece names the type whose rules it takes (`like: "bush"`, `like: "stairs"`). A plant of
  one's own then may stand in a hedge, a staircase of one's own opens the floor above and may leave its room. Today only
  catalog types have such rules (`belongTogether` and the stairs in `src/house/place.ts`).
- **An opening in a floor**: a field of its own instead of the trick with the stairs, for a void, a gallery, a shaft.
  `stairOpenings` then is one source of openings among two.

Open: whether the first two are one field (`like: "nothing"`), what the helper is told about them (it must not use them to
silence a real mistake), and whether a host shows them to the person.

## The helper's guides on demand, as skills (2026-12-28)

Built: the prompt has the plan of the house in short (`src/agent/plan.ts`), and what only rare wishes need is a guide that
the helper reads with `guide(name)` in a program (`topics` in `src/agent/guides.ts`). The usual wish still needs no
lookup: the prompt keeps placing, the building, the catalog and the design of pieces in full, and of each guide one line,
with the call for the simple case where there is one. `skills()` gives the guides as data in the form of
[Agent Skills](https://agentskills.io).

| characters, with papers (`documents: true`) | before | now |
| --- | --- | --- |
| whole prompt, example house | 26,649 | 22,399 |
| the plan, example house | 8,808 | 7,139 |
| the plan, with 300 more things in the garden | 23,678 | 7,365 |
| the plan, with 450 more things that all have a name, and 90 cables | 57,091 | 16,942 |

A plan of up to 12,000 characters has every thing with its place. A longer one has the things as ids by type in each room,
and over 25,000 characters what is outside and the cables are mostly counted: a wish then takes a look into the house in
the same program, no call of its own.

Open:

- **Skill folders, written by hosts.** The way to the agent is the host's. ACP v2 has no way to hand an agent skills: an
  agent lists its own, and a client can only name one of those. An agent with tools of its own (Claude Code, Codex,
  Gemini) finds skill folders in the folder it works in: a host could write `<name>/SKILL.md` there from `skills()`. That
  works only where the agent keeps its own tools, at least the ones that read. `systemPrompt` would then need an option
  that leaves the lines out. Until then `guide(name)` works for every agent alike.
- **Measuring.** A lookup costs one more tool call, and a helper that doesn't look a thing up guesses. A fixed set of
  wishes, run before and after, would show both.
- Where Codex really cuts a prompt has not been measured; if it cuts at the end, the plan is what goes, the garden first.

## A film that is not the house's: what a stage needs from here (2026-12-28)

`film()` is the film *of a house*: its targets are the house's ids, its checks are walls, ceilings and roofs, its things
are furniture, and doors open for its camera. It stays that (housewizard keeps such films with the house, contexter has
them as `.film.yaml`). It is not the place for people: figures come from formfolk, which is a sibling and knows nothing
of houses, and they need what this film has not, targets that move, a time that follows what somebody does, a timeline
of their own.

A host with a stage of its own (contexter's 3D stage in an animation: three.js code an agent writes, with its own
shots, animals and formfolk's characters) keeps its own camera when houses and sceneries come onto that stage (owner,
2026-12-28). From here it takes the world and what the world knows, not the film:

- **The world**: a house or a scenery as a three.js group, as a view builds it.
- **Where things are, by name**: the point and the box of a door, a room or a piece (`extentOf`), the height of the
  ground, where one sits and how high, the ways through a house or a place. A camera needs them to look at something,
  a figure to walk and to sit.
- **The check for any camera's way**: today `checkFilm` takes what `rehearse(house, film)` made of a `Film`. Open: a
  form that takes a way as samples (a time, where the eye is, where it looks), so that "through a wall", "through the
  roof", "too fast" and "a jerk" can be told of a camera that code moves. The host tells its agent after a write, as
  it does for a film file.
- **The way drawn**: `CameraPath` takes a rehearsal too; the same opening, samples and remarks.

The price is two languages for cameras, the film's keys here and the stage's shots there; two hosts with two aims can
carry that.

**A stage shows a single house since 2026-12-28** (contexter, with `formhouse/three` in its page: the host fills the
house, plain data crosses into the page, the page builds). So the check for a camera's way has a user now. What that
first host missed here, each small:

- **A door that opens at a second**: its leaf is built into the opening. A stage needs it as an object of its own that
  turns about its hinge.
- **`roomBox`, `frontOf` and `middleIn` are not exported**: the host worked out by itself where somebody stands in
  front of a piece.
- **`buildStructure` brings reflections of its own** (`envMap` on its materials); a host with its own light takes them
  off afterwards. An option to leave them out would do.
- **No `./package.json` export**: a host that keeps what it built by this library's version reads the file by its path.

And for a scenery on a stage, which is next there:

- **`buildScenery` merges all houses by material** (19 meshes for 40 houses): right for a place that only stands, but
  no roof can lift and no door can open. Open: building chosen houses unmerged.
- **A place that stays the same over releases**: `freezeScenery` writes whole houses into the scenery, some 15,000
  characters each, more than a host lets a file that is read while one types have. Open: the grown place as a file of
  its own that is not grown again.
