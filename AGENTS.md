# AGENTS.md

Houses as data: format, checks, edits, three.js objects, and the tools of an agent that works on them. This file is for
working **on** formhouse; the README shows how to use it.

## Commands

```bash
bun install
bun test                 # everything but the built package
bun test test/lines.test.ts   # one file
bun run typecheck        # bun check; tsc only builds dist/
bun run lint             # warnings fail
bun run fmt              # single quotes, no semicolons, 120 columns
bun run build            # dist/ with types
bun run test:node        # dist/ in Node, after a build
bun run test:pack        # packs, installs in an empty folder, loads every entry, runs the README
```

## Layout

- `src/house/`: the format (`schema.ts`), its checks (`validate.ts`), edits (`edit.ts`, `store.ts`), where things stand
  (`place.ts`, `snap.ts`), stairs, roofs, cables (`lines.ts`), circuits (`power.ts`), ways (`motion.ts`), the plan as SVG.
- `src/agent/`: `prompt.ts` and `tools.ts` for the house, `design.ts` and `drawing.ts` for one piece or one pattern;
  `script.ts` is the `run` tool, `program.ts` the sandbox.
- `src/build/`: three.js objects, `objects/` one file per group of furniture; `textures.ts` computes all surfaces.
- `src/view/`: `stage.ts` has the scene and takes pictures, `house-view.ts` is the slim viewer on it.
- `src/index.ts` and the `index.ts` of each folder are the public API, name by name. `src/de.ts` has the German texts.

## Rules

- `src/house` and `src/agent` never import three.js, `src/build` or `src/view`, and touch no page
  (`test/entries.test.ts`): servers and workers load them. `src/build` touches a page only where there is one.
- **The house format stays compatible.** Every house that was ever valid must still open: new fields are optional, and an
  old one gets a new meaning only together with a migration and a test.
- psychoscript is the only runtime dependency, three.js a peer. No `==` pins.
- English first: names, messages, comments, defaults. Texts for people go through `Words` (`words.ts`), examples in
  prompts through `Examples` (`examples.ts`), both with a German version in `de.ts`. The words by which things are
  recognised (rooms, devices) may be in any language.
- Errors and warnings are read by agents: say what is wrong and what to write instead.
- The prompts have a limit: Codex cuts longer ones (`test/tools.test.ts`).
- Relative imports in `src` end in `.js`, for Node.
- Comments are plain sentences and only where they say something the code doesn't. Short modules, small functions.
- The code in the README runs in the tests (`js` blocks) or is type-checked (`ts`).
- User-visible changes get a line under `[Unreleased]` in `CHANGELOG.md`.

## Releases

The version is in `package.json`. A pushed tag `vX.Y.Z` publishes to npm through Trusted Publishing.
