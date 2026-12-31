# AGENTS.md

Houses as data: format, checks, edits, three.js objects, and the tools of an agent that works on them. This file is for
working **on** formhouse; the README shows how to use it.

## Commands

```bash
bun install
bun test                 # everything but the built package
bun test test/lines.test.ts   # one file
bun run typecheck        # bun check
bun run lint             # warnings fail
bun run fmt              # single quotes, no semicolons, 120 columns
bun run build            # dist/ with types, one file per entry (bun build --dts)
bun scripts/layouts.ts out/x.scenery.yaml --seeds 10   # street plans in numbers (docs/layouts.md); out/ is git-ignored
bun scripts/look.ts "A quiet mountain village" -o out/village   # `placeFrom` as files, `--as home` or `--as room` the other two (docs/weights.md); needs OPENROUTER_API_KEY
bun scripts/from-glb.ts all models/ -o out/pieces   # finished 3D models rebuilt as pieces, with a page to look through; `measure`, `look` and `compare` for one (docs/from-models.md)
bun run demo             # demo/dist/, the page where a sentence becomes a town (each green push to main puts it on phil65.github.io/formhouse); `demo:serve` builds it and serves it on localhost:4180/formhouse/
bun run test:node        # dist/ in Node, after a build
bun run test:pack        # packs, installs in an empty folder, loads every entry, runs the README
```

## Layout

- `src/house/`: the format (`schema.ts`; `format.ts` is its text, written by `bun scripts/format.ts` as is `docs/parts.md`, all shapes and fields of a part), the fields and
  what may be in them (`shapes.ts`, also for `json-schema.ts`), its checks (`validate.ts`, all of them as data:
  `check.ts`; `building-check.ts` for walls, rooms and stairs, `blocked.ts` for what a change has cut off), the way from one place to another (`route.ts`, on the map of `terrain.ts`), edits (`edit.ts`, `store.ts`; whole walls, rooms and storeys in one step: `move-wall.ts`, `room-ops.ts`, `storey.ts` on `walls.ts`), where things stand (`place.ts`, `snap.ts`), stairs, roofs, cables
  (`lines.ts`), circuits (`power.ts`), how much there is of everything (`quantities.ts` on `wall-areas.ts` and `ceilings.ts`; where walls and roofs end is in `tops.ts` and `wall-faces.ts`, which the builders read, too), how free a furnished room is (`room-free.ts`), ways (`motion.ts`), films (`film.ts`, `film-check.ts`; `way-check.ts` for cameras of others), files a house names
  (`files.ts`), finished 3D models among them (`model.ts` on `glb.ts`; drawn by `src/build/models.ts`, see `docs/models.md`), plans to draw over (`underlay.ts`), a house in one file (`parcel.ts`), the plan as SVG.
- `src/props/`: pieces in files of their own. `program.ts` runs one (the only file here that loads the sandbox), `fill.ts` all of a
  house with what stands on them (`onto.ts`), `edit.ts` changes a house that has some, `text.ts` makes a file from a piece. The types
  for such a file are the entry `src/piece.ts`. Rooms that furnish themselves are files, too (`room.ts` runs one, `furnish.ts` tells it what is
  there and finds the places, with `src/house/ways.ts` for the ways to walk; types: `src/room.ts`): in a filled house their things are
  objects as any other, and `src/house/rooms.ts` puts them there and takes edits of them back into the room's `changes`. The pieces that come along are in `pieces/` at the top, the rooms in `rooms/`; `src/pieces/` and `src/rooms/` are written from
  them by `bun scripts/pieces.ts`, and `standard.ts` lists them. `examples/gnome/` and `examples/midcentury/` are looks with pieces of their own. What needs no program is in
  `src/house/props.ts`: the type of a filled house, and what keeps its parts out of the saved one. Looks are in `src/house/look.ts`, changes
  by hand to what a program has made in `src/house/changes.ts`, for pieces and sceneries alike. The design: `docs/props.md`, `docs/rooms.md`; what
  all files that make something have in common: `docs/programs.md`. What one level tells the next, from a street down
  to a chair, and where that is going: `docs/levels.md`; what is usual in a place, as weights: `docs/weights.md`.
- Several things that one program makes, kept in the house with it (`builds`): `src/house/builds.ts` finds what was changed by hand and lays it over, `src/props/build.ts` runs the program (`docs/builds.md`).
- `src/agent/`: `prompt.ts` and `tools.ts` for the house, `plan.ts` the house in short for the prompt, a large one shorter still
  (`text.ts`: all of it),
  `guides.ts` the texts that hosts take by themselves and the guides that are read on demand,
  `design.ts` and `drawing.ts` for one piece or one pattern; `script.ts` is the `run` tool, `program.ts` runs what it is given,
  `moves.ts` and `films.ts` what `move()` and `film()` read, `try-room.ts` is `tryRoom()`; `tryPlan()` is in `src/scenery/plans/try.ts`.
- `src/sandbox/`: code of somebody else. `code.ts` runs it in psychoscript, with its errors at the line of the text and no slow
  regular expression (`regexes.ts`); `generator.ts` runs a file that makes data from an input, dice and options, with helpers that
  check what they are given; `ours.ts` knows the files that come along by their exact text: those need no guard and start faster; `options.ts` is what such a file may let one set, for styles and pieces alike. Nothing here is about houses.
  The entry `src/program.ts` hands it to hosts with kinds of programs of their own.
- `src/build/`: three.js objects, where they stand (`placing.ts`) and from where a camera sees them (`poses.ts`),
  `objects/` one file per group of furniture; `textures.ts` computes all surfaces.
  `lawn.ts` says where grass grows around a house and draws its edges, `blades.ts` has the blades: one patch that the card puts around the camera.
  `scenery/meadow.ts` does the same for a whole place, on its hills.
- `src/scenery/`: a settlement from a small file. `fields.ts` is the table of its fields, for the checks and the schema, `check.ts` says
  what is wrong with one, `layout.ts` puts ways (`ways.ts`), plots
  (`plots.ts`) and hills (`ground.ts`) together. Where they go is a `Plan`, made by `village.ts`, `city/` or `layouts/`. New kinds under `layouts/` return `Streets`.
  The network shares junctions to the millimetre. Names and the number of houses move no street. See `docs/layouts.md`. `districts.ts` lays what `changes` says about a way and a block under what it says about a plot, `kinds.ts` has the kinds of ground with their surfaces and trees, `water/` where a sea, a river and a lake go and how ways get over them (`said.ts`: who says which water there is), `grow.ts` makes the place, `finish.ts` puts changes by hand and pieces into its houses,
  `freeze.ts` keeps them as they are. A style (`style.ts`) is how much room its houses need
  and one function from a plot and a seed to a `House`: nothing else knows about `fachwerk/`, whose rules `rules.ts` runs. A style
  that is a program goes through `program.ts`, which is only loaded then; `fit.ts` says whether a house fits its plot. Those that
  come along are in `styles/` at the top; `src/scenery/styles/` is written from them by `bun scripts/styles.ts`.
  `sentence/` makes a scenery and its look of a sentence with a decision model that the caller asks (`placeFrom`): `questions.ts` has what is asked. `home.ts` and `room.ts` do it for one home (wishes of `growPlan`) and one standard room, on the same `answers.ts` and `asked.ts`,
  and what of the pieces is a matter of taste is in `src/pieces/taste.ts`. Nothing in `src` asks a network. See `docs/weights.md`.
  Chance and sizes come from `dice.ts`. `house.ts` makes one house by itself with all of that, from the few lines that name a style (`docs/house.md`). `insides/` makes a house one can go into, only for those somebody asks for: `household.ts` says which
  rooms somebody wants, `frames.ts` where stairs and halls can go, `fill.ts` puts the rooms there, `home.ts` takes the best of it, `doors.ts` leads into all of them, `grow.ts` furnishes them; `grow-rooms.ts` divides the house an agent works on. What a kitchen
  or a bath is like, for all who plan homes, is the table in `homes/kinds.ts`, and `homes/judge.ts` says what is wrong with a plan (`bun scripts/plans.ts` for numbers and a sheet, `bun scripts/sweep.ts` for homes nobody would move into: run it after each change to `insides/`). `corridors/` plans a large building, as a trial one storey of a school: the corridors first (`skeleton.ts`), then rooms in rows beside them (`rows.ts`) by the table of `kinds.ts`; `offers.ts` has the buildings of one shape for the rooms, `refusal.ts` says why none goes and what would, and `doors.ts` says whether doors lead into all of them (`bun scripts/corridors.ts` for a sheet). `outside/` puts things around the houses
  once they stand: `words.ts` says what a file may say and what suits a ground, `site.ts` what is free, then `gardens.ts`, `things.ts`, `land.ts`; it moves nothing that was there. `src/build/scenery/` draws the result. The design: `docs/scenery.md`.
- `src/geo/`: real-world 3D geographic importers (`formhouse/geo`, pure data and query builders, zero network or extra dependencies): shared projection, OBB/roof/facade house builder and scenery assembler (`project.ts`, `house.ts`, `scenery.ts`), multi-source composition and single-house extraction (`compose.ts`), Terrarium DEM tile math/sampler (`terrarium.ts`), German Open LoD2 CityGML/CityJSON (`lod2.ts`), Overture Maps (`overture.ts`), and OpenStreetMap Overpass (`overpass.ts`). See `docs/geo.md`.
- `src/steps.ts` is long work in short steps, at once or with breaks for the page and a signal that stops it; `src/kept.ts` what
  was made for one version of a place and serves the next. Both are for growing and building a scenery again after a change.
- `src/view/`: `stage.ts` has the scene and takes pictures, `cameras.ts` the ways of looking (its walk: `walk.ts`, the way
  down into it: `descent.ts`), `house-view.ts` is the slim viewer on both. Other viewers build on the same two: buttons, texts
  and whatever edits a house stay there. `projector.ts` shows films in the place of a stage, `reel*.ts` draw them.
- `demo/` is a static page on all of that (`placeFrom`, `growScenery`, `SceneryBuilder`), not in the package: `main.ts` has the order of things, `stage.ts` the 3D, `walk.ts`
  the walk, `ask.ts` the visitor's key and acp-web, `place.ts` what is told and the files to download. Its Content-Security-Policy lets it ask OpenRouter and nobody else. The key never gets
  into the address, a log or a message.
- `src/index.ts` and the `index.ts` of each folder are the public API, name by name. `src/de.ts` has the German texts.

## Rules

- `src/house`, `src/scenery`, `src/sandbox` and `src/agent` never import three.js, `src/build` or `src/view`, and touch no page
  (`test/entries.test.ts`): servers and workers load them. `src/build` touches a page only where there is one.
- **The house format may change for the better** (owner, 2026-12-30: hardly anybody has houses in it yet). Judge a change by the format it leaves behind, not
  by the work of converting. One that older houses don't survive raises `version`, says so in the changelog, and brings a conversion with a test: a host that
  updates itself must not refuse the house of yesterday. What needs no break needs none: new fields are optional.
- The library reads no files. `filesOf` says what a house names, the host hands in what is in it, and that stays beside
  the house (`MaterialLibrary.setFiles`), never in it. A new use of files gets a `FileKind` and an entry in `filesOf` and
  `fileProblems`.
- A house with the parts of its props in it (`FilledHouse`) is to look at. What changes, keeps, writes or checks a house takes a
  `WrittenHouse` and calls `refuseFilled`.
- psychoscript is the only runtime dependency, three.js a peer. No `==` pins.
- The package is bundled again by its hosts: it puts nothing into their page and never asks where it lies (no
  `modulepreload`, no `import.meta.url`; built with `--no-module-preload`, `test/pack-smoke.mjs` looks).
- English first: names, messages, comments, defaults. Texts for people go through `Words` (`words.ts`), examples in
  prompts through `Examples` (`examples.ts`), both with a German version in `de.ts`. The words by which things are
  recognised (rooms, devices) may be in any language.
- A film never touches the house on view: `reel.ts` has a scene of its own with copies that share shapes and surfaces. What
  a film changes of those it clones. Always the same number of lights, everything drawn once before it begins: else the
  card builds programs halfway. `Stage.onDiscard` says when the copies have to go.
- Errors and warnings are read by agents: say what is wrong and what to write instead. They are `Fault`s: also hand in the
  thing and the field, `checkHouse` makes a path of it.
- A scenery that is built or grown again is exactly what it would be from scratch (`test/rebuild.test.ts`). So the key of what is
  kept has everything it was made from, and only who called for it holds it: no cache of a module.
- A scenery gives the same place in Node, Bun and every browser: no `Math.random`, no `Math.hypot` or `**` with fractions, and what comes from
  sines, tangents and the like is rounded before anything is decided by it (`dice.ts`). In `styles/` the sandbox does that for all of `Math`, only `**` with
  fractions is not to be there. It may change from release to release.
- The prompts have a limit: Codex cuts longer ones (`test/tools.test.ts`). What a simple wish needs is in it; long texts for
  rare wishes are a guide (`topics` in `guides.ts`) with one line there. Where the prompt has no room for that line, the guide says
  `byNote`: it is found by `guide()` as the others, and the notes after a change name it once in a chat when one of them may be about it
  (`MEANT_HINT`, `mayBeMeant` in `script.ts`). Only for a guide that such a note leads to. Ideas for later: `docs/ideas.md`.
- Relative imports in `src` end in `.js`, for Node.
- Comments are plain sentences and only where they say something the code doesn't. Short modules, small functions.
- The code in the README runs in the tests (`js` blocks) or is type-checked (`ts`).
- User-visible changes get a line under `[Unreleased]` in `CHANGELOG.md`.

## Releases

The version is in `package.json`. A pushed tag `vX.Y.Z` publishes to npm through Trusted Publishing.
Before a release that changes what a page builds or moves (`src/build`), try it in a host: `bun run build`, `bun pm pack`,
install the file in a worktree of an app that uses it and render one sheet of a stage with a house on it. The tests here build a house
by itself; a host moves and regroups its parts, and 0.17.0's sliding and garage doors left the wall there until that was tried.
