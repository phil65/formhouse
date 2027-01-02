# Builds: several things that one program makes

A stadium, a market, a row of beach huts, a fence: things that belong together, whose measures hang together, and of which somebody later
wants more rows or another color. A **build** is the program that made them, kept with the house.

```json
{
  "objects": [{ "id": "market.stall-1", "type": "custom", "group": "market", "parts": [] }, { "id": "oak", "type": "tree" }],
  "builds": [{ "id": "market", "from": "market.build.ts", "position": [12, -8], "options": { "stalls": 8 }, "controls": [], "things": ["stall-1"] }],
  "sources": { "market.build.ts": "export const options = { stalls: { … } }\nexport default function market({ stalls }, dice) { … }" }
}
```

```ts
import { rebuild } from 'formhouse'

const before = store.house
const { house, waiting, problems } = await rebuild(before, 'market', { options: { stalls: 8 } })
// It throws when somebody has changed the house meanwhile.
store.commit(house, 'more stalls', undefined, before)
```

For an agent it is `build("market", { code, at, options })` in a program, `set("market", { options })` to change it and `build("market")` to read it,
with the guide `builds`.

## How it works

**The things are ordinary things of the house.** Whoever shows, moves, checks, keeps or sends a house has nothing to know of builds, and nothing runs when one
is opened. The build has the names of what it made (`things`), and `stall-1` is `market.stall-1` in the house: a copy of it is a thing of its own.

**Changes by hand are found, not recorded.** When something is set, the program runs twice: as it was, and as it is now. What the house has other than
the first run made was changed by somebody, and is laid over what the second one makes. So any way of changing a house will do, and
undo is the undo of the house.

| Somebody has … | and the program runs again |
| --- | --- |
| moved or turned a thing | it is as far from where the program puts it now as it was before: a mast goes outwards with a stand that gets deeper; `along` says from where to where |
| painted a part, changed a field | as they left it, by the name of the part |
| taken a thing or a part away | it stays away |
| changed one that isn't made now (row 40 of 30) | the change waits in `changes` of the build, and counts again when it is made; `waiting` names it |
| made a change that can't be done now | it waits as well, and `problems` says why |
| given a thing altogether other parts | they stay, and the program has no say in the parts of this thing any more |

`changesByHand(house, id)` tells what it is at the moment.

**What goes wrong changes nothing**: `rebuild` rejects with a `BuildError` that has the line of the program, and the house that was given is as it was. So it does when the program that made
what is there does not run any more, for then nobody knows what was changed by hand. `fresh: true` makes it without these changes.

## The program

One function as in [all such files](programs.md), but it hears nothing of the house: only its options and the dice. `thing(name, { at, rotation, …fields })` makes a thing,
`arc({ … })`, `arcPoints({ … })` and `offset(points, by)` help with [curves and outlines](parts.md), `cutAll(parts, cuts)` takes the same hole out of several parts, and the function gives back `{ things: [ … ] }`. What it changes about a thing after `thing(…)` counts as well, and is checked. Names of things and parts should stay the same when an
option changes: changes are kept by them. A run may take 5 seconds, and make 500 things with 20,000 parts.

Several builds can have the same program (`like`): a change of it goes for all of them. A build of which nothing is left is gone, and its program with it.

## Why like this

Decided 2026-12-30. An agent had built a stadium with a few programs, and the next one found 7,200 parts and no program. Codex and Gemini were asked what they would do, each by itself and
without having heard of our own ideas, and all came to the same: data for what people touch, programs for what is generated, changes laid over it.

- **Not the whole house as one program**: every sofa somebody drags would be a change of code, and one mistake would take the house away.
- **Not the programs an agent has run, to run them again**: each begins with the house as it was at that moment.
- **Not filled in when it is shown, as rooms are**: every host would have to run programs before it can show a house, and those of strangers when it opens a file. The price is that
  the file has the parts as well as the program.

## Tried with agents

2026-12-30, two fresh ones after each other, without pictures. The first was asked for a small vineyard, "not sure yet how large": it read the guide, chose a build by itself and made
rows, length and spacing options; 4 programs, no errors. Then the press was moved by hand, and the second was asked for eight rows with more space and a bucket at the press: 2
programs, no errors. It found out by itself that the press would have gone along by 4.75 m; since then that is told.

## Later

- Sliders for builds in the apps: `controls` has what they need.
- Walls, zones and roofs in a build; so far it makes things only.
- Programs that share functions through a file.
- Pieces of the workshop (`recipe`) and `*.house.ts` on the same footing.
