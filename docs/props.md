# Props: furniture and other things in files of their own

A **prop** is one thing that is used in many places: an armchair, a street lamp, a fountain. It is a small file, and houses,
[settings](settings.md) and films name it. **Nothing of this is built.** It comes after styles as programs, which need the same
sandbox.

What is there today:

- A house has things from the catalog (`type: "sofa"`) and things made of parts (`type: "custom"`).
- Behind most of the latter is a program of the workshop, kept in their `recipe`: `param()` makes the sliders, `part()` the shapes.
- `Furniture` keeps a person's own pieces, in the storage of the host. **A house gets a copy**, so nothing there changes a house.

What is missing is a piece as a file, and a house that names it instead of having a copy.

## The file

`armchair.prop.ts` is one program of the workshop as it is today, with the same functions. There is no second language to learn, and
a recipe with one step is already such a file.

```ts
const wide = param('width', 0.8, { min: 0.6, max: 1.4 })
const fabric = param('fabric', '#7a8f6a')
piece({ name: 'Armchair' })
part('seat', { shape: 'cushion', size: [wide, 0.7, 0.2], at: [0, 0, 0.25], surface: `fabric:${fabric}` })
part('leg', { shape: 'cylinder', size: [0.05, 0.05, 0.25], at: [wide / 2 - 0.08, 0.27, 0], mirror: 'xy', surface: 'wood' })
```

- It gives parts and controls, and always the same ones for the same values. No chance, no time, no other files.
- `mine()` and `setParam()` make no sense in it, and are refused with a word on what to do instead.
- It is checked like a piece in the workshop: `validateObject`, and `designProblems` for what floats or has a size nothing has.

## In a house

```json
{ "id": "chair-1", "type": "custom", "from": "armchair.prop.ts", "values": { "width": 0.9 }, "floor": "ground", "position": [2, 3], "rotation": 90 }
```

`from` is instead of `parts` and `recipe`; both together are an error. `values` are those that differ from the file's own.

**formhouse reads no files.** The host resolves the names, as with a style:

1. `propsIn(house)` says which files a house names.
2. The host reads them. What a name is relative to, and who may read what, is up to the host.
3. `fillProps(house, sources)` runs each program once for each set of values and gives a house with all parts in it.

Checks, plans, views and films get the filled house and need to know nothing about props: size, room around it, what stands on it,
light and power work as for every custom piece. Edits go to the house as it was written. **What is filled in never gets into the
file**; this is what the types should make impossible to mix up.

A prop that is missing or stops is an error at the object that names it, with the line in the prop's file. In the picture a plain
box of 0.5 m stands there: the rest of the house still shows.

## Named or copied

| | Named (`from`) | Copied (`parts`, `recipe`) |
| --- | --- | --- |
| The prop's file changes | every house changes | nothing changes |
| The house alone in another place | needs the prop, too | is complete |
| Size in the file | one line | often several kB |

- Hosts with files should name, hosts that keep everything in a house should go on copying. `Furniture` stays.
- `embedProps(house)` makes a copy of each: for a file that goes to somebody else, or for changing one piece by hand.
- The other way round, a piece from the workshop becomes a prop: its steps as one program, when it has no `base` and takes nothing
  from other pieces.
- A thing that is only in one house stays there. No house has to be cut into files.

## Elsewhere

- **In a setting**: `things: [{ from: fountain.prop.ts, at: square }]`. Many of one kind, like lamps along a way, are one shape drawn
  many times. What a place is called there is open.
- **In a film**: `buildProp(parts, lib)` gives the three.js object by itself, without a house around it.

## Models from elsewhere

A `.glb` or a CAD part is a finished shape: no parts, no sliders, no colors to change. As `from` it needs its size in metres, which way
its front is, and a box to check against. That is a kind of thing of its own (`type: "model"`) with a builder the host gives, and it
is a second step: the checks see one box, and files are large.

## Order

1. Files, `propsIn`, `fillProps`, `embedProps`, the error with its line.
2. `buildProp` for films.
3. Things in a setting.
4. Models.

## Open

- **Props in props**: a set table with six chairs. Useful, but needs a limit for the depth and a check for circles. Not in the first
  step.
- **A house as a prop**, for a doll's house or a village of houses made by hand. The latter is `keep` in [settings](settings.md#later).
