# Props: furniture and other things in files of their own

A **prop** is one thing that is used in many places: an armchair, a street lamp, a fountain. It is a small file, and houses name it.
Naming props in houses is built; sceneries, films and finished models are not, see [Later](#later).

A house can hold a piece in two ways, side by side: **inline**, with its `parts` and the `recipe` they came from, or **named**, with
`from` and `values`. `Furniture` still keeps a person's own pieces and gives a house copies.

## The file

`armchair.prop.ts` is one program of the workshop, with the same functions. There is no second language to learn, and a recipe with
one step is already such a file.

```ts
const wide = param('width', 0.8, { min: 0.6, max: 1.4 })
const fabric = param('fabric', '#7a8f6a')
piece({ name: 'Armchair' })
part('seat', { shape: 'cushion', size: [wide, 0.7, 0.2], at: [0, 0, 0.25], surface: `fabric:${fabric}` })
part('leg', { shape: 'cylinder', size: [0.05, 0.05, 0.25], at: [wide / 2 - 0.08, 0.27, 0], mirror: 'xy', surface: 'wood' })
```

- It gives parts and controls, and always the same ones for the same values. No chance, no time, no other files; TypeScript is fine.
- `mine()`, `setParam()`, `look()` and `show()` make no sense in it, and are refused with a word on what to do instead.
- `piece({ name, lift })` says what it is called and how high it hangs where the house says nothing else.
- A value for a name that no `param` in the file has is an error, also when the name is there as something else. One whose `param` is only
  not reached with these values (the color of a cushion that is off) may stay.
- It is checked like a piece in the workshop: a wrong part is an error with its line, and `designProblems` says what floats or has a size
  nothing has.
- One run may take 3 s and make 2,000 parts.

## In a house

```json
{ "id": "chair-1", "type": "custom", "from": "armchair.prop.ts", "values": { "width": 0.9 }, "floor": "ground", "position": [2, 3], "rotation": 90 }
```

`from` is instead of `parts` and `recipe`; both together are an error. `values` are those that differ from the file's own.

**formhouse reads no files.** The host resolves the names, as with pictures:

1. `filesOf(house)` says which files a house names; those of props have the kind `prop`.
2. The host reads them (`readFiles`). What a name is relative to, and who may read what, is up to the host.
3. `fillProps(house, files)` runs each program once for each set of values and gives `{ house, problems, of }`: the house with all parts
   in it, what is wrong, and what each prop is. With `before`, what came out the last time, only what is new runs. All together may take 15 s
   (`timeout`), and `signal` stops them.

Plans, views and films get the filled house and need to know nothing about props: size, room around it, what stands on it, light
and power work as for every custom piece.

**What is filled in never gets into the file.** The filled house is a `FilledHouse`: `applyOps`, `HouseStore` and `packHouse` take none, by
type and when they run, and `checkHouse` refuses it, too. Whoever writes one by hand gets a file with `from` and `parts`, which is an error. So two functions take the house as
it was written, and `of` beside it:

- `checkHouse(house, { files, props: of })` checks it with all parts, and its paths are those in the file.
- `applyOps(house, ops, findPiece, { props: of })` places things by their real size. `editWithProps(house, ops, read)` does the same and
  runs props the ops name for the first time; one that is broken is refused there.

A prop that is missing or stops is an error at the object that names it, with the line in the prop's file:
`object "chair-1": the file "armchair.prop.ts", line 3, stopped: ...`. In the picture a plain box of 0.5 m stands there, as for a house
nobody has filled: the rest still shows.

For an editor of such files there is `checkProp(text, { values })`: parts, size, controls, and errors and warnings with their lines.

## Named or copied

| | Named (`from`) | Copied (`parts`, `recipe`) |
| --- | --- | --- |
| The prop's file changes | every house changes | nothing changes |
| The house alone in another place | needs the prop, too | is complete |
| Size in the file | one line | often several kB |

- Hosts with files should name, hosts that keep everything in a house should go on copying.
- `embedProps(house, files)` makes a copy of each, or of some (`ids`): for a file that goes to somebody else, or for changing one piece by
  hand. The copies keep their sliders. `packHouse` refuses a house that still names props.
- `propText(object)` goes the other way round: the steps of a piece as one program, when it has no `base` and takes nothing from other
  pieces. `setParam`, `look` and `show` do nothing in that file. It runs the text and compares, or says why the piece can't be a file.
- A thing that is only in one house stays there. No house has to be cut into files.

## Limits

- Materials of a house can be named in a prop, but then it only looks right in houses that have them.
- A prop has one surface per part and no slots to paint: its colors change by its `values`.
- There are no types for `param`, `part` and the others for an editor yet.

## Later

Nothing of this is built.

1. **In a film**: a function that gives the three.js object of a prop by itself, without a house around it.
2. **In a scenery**: `things: [{ from: fountain.prop.ts, at: square }]`. Many of one kind, like lamps along a way, are one shape drawn many
   times. What a place is called there is open.
3. **Models from elsewhere**: a `.glb` or a CAD part is a finished shape, with no parts, no sliders, no colors to change. It needs its size in
   metres, which way its front is, and a box to check against. That is a kind of thing of its own (`type: "model"`) with a builder the host
   gives: the checks see one box, and files are large.

Open:

- **Props in props**: a set table with six chairs. Useful, but needs a limit for the depth and a check for circles.
- **A house as a prop**, for a doll's house or a village of houses made by hand. The latter is `keep` in [sceneries](scenery.md#later).
