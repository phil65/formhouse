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

The prompt of a helper is long, and most of it is not needed for most wishes. Measured with what a host calls its own
things and with papers (`documents: true`), 0.7.0:

| | example house | a large house, 165 things |
| --- | --- | --- |
| whole prompt | 27,451 | 39,389 |
| the plan of the house | 8,893 | 20,877 |
| `run` | 4,661 | |
| designing a piece (`custom`) | 4,325 | |
| the catalog | 2,817 | |
| papers and floor plans | 2,770 | |

The test (`test/tools.test.ts`) only measures the example house without `documents`. Where Codex really cuts has not been
measured; if it cuts at the end, the plan is what goes, the garden first.

Two steps, the first without any new idea:

1. **A shorter plan**: sizes only where they differ from the catalog, things of one type in one line (46 bushes), the
   garden and the other floors as a summary. `house.text(id)` already gives the rest.
2. **Guides on demand**, in the form of [Agent Skills](https://agentskills.io): the standard as it is, so that nothing has
   to change when agents take skills from a host, and rather that than a help tool per topic. A skill is a name, a
   description of when to use it, and a `SKILL.md`. The prompt lists names and descriptions; the text is read when a wish
   needs it.
   - Candidates: rebuilding from a floor plan (about 2,300 characters), cables and pipes (900), building storeys, flats
     and balconies (1,000), films. Not the design of pieces: it is needed often, and a helper that has to fetch it first
     builds three boxes.
   - Here: `guides()` gets a sibling that gives the skills as data (`name`, `description`, the text of the `SKILL.md`),
     and `systemPrompt` takes an option that leaves their text out.
   - The way to the agent is the host's. ACP v2 has no way to hand an agent skills: an agent lists its own, and a client
     can only name one of those. Two ways there are today:
     - An agent with tools of its own (Claude Code, Codex, Gemini) finds skill folders in the folder it works in. The
       host writes them there and the prompt needs no list. It works only where the host leaves the agent its own tools,
       at least the ones that read.
     - A helper without a harness (a model behind an API) gets the list in the prompt and reads the text through a tool
       the host has anyway, one that lists and reads by name (papers, a shell).

What it costs: one more tool call for a wish that needs a guide, and a helper that doesn't fetch it guesses. A fixed set of
wishes, run with and without, would show both.
