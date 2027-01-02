# formhouse

Houses as data, for people and for agents: rooms, walls, windows, roofs, stairs, furniture, a garden, and the cables in
the walls. TypeScript, three.js for the pictures.

- **A plain JSON format** with a strict check. What doesn't fit together (a sofa in the wall, a window wider than its
  wall) is said in words, with what to do about it.
- **Editing that thinks along**: a place can be words ("against the north wall of the living room, facing the fire"),
  walls take their rooms along, stairs open the floor above them, cables find their way around doors.
- **It looks like a house**: walls with real openings, roofs that join, some 70 kinds of furniture, computed textures,
  sun and shadows by month and hour. Any piece can also be described by its parts.
- **Tools for an agent**: it writes small programs that run in a sandbox ([madmanscript](https://github.com/phil65/madmanscript)),
  all or nothing, and looks at pictures of what it did.
- **Answers about a real house**: areas and [how much of everything](docs/quantities.md), floor plans to print, circuits
  and what may hang on them, and whether the sofa gets up the stairs.

```bash
npm install formhouse three
```

It needs Node 24 or newer: the programs of an agent don't run in an older one.

`three` is only needed for the entries that draw. Metres and degrees everywhere; x is east, y is north, z is up.

| Entry | What is in it | Also needs |
| --- | --- | --- |
| `formhouse` | format, checks, edits, undo, places, stairs, plans, quantities, cables, circuits, ways, films | nothing |
| `formhouse/agent` | tools, prompts and guides for an agent | nothing |
| `formhouse/three` | a house as three.js objects | `three` |
| `formhouse/view` | a house on a page, and pictures of it | `three`, a browser |
| `formhouse/scenery` | a village or a city from a small file, a house from a few lines | nothing |
| `formhouse/geo` | real-world places from Overpass, Overture, CityGML and Terrarium elevation tiles | nothing |
| `formhouse/piece`, `formhouse/room`, `formhouse/suite`, `formhouse/home` | types for files of your own: a piece, a room, a suite, the program of a house | nothing |
| `formhouse/program` | what runs such files, for a host with [kinds of programs of its own](docs/programs.md#kinds-of-your-own) | nothing |
| `formhouse/example` | a small house to begin with | nothing |
| `formhouse/de` | the texts in German | nothing |

## A house is data

```js
import assert from 'node:assert/strict'
import { applyOps, blankHouse, clearArea, planSheet, validateHouse } from 'formhouse'

const empty = blankHouse('Cabin', { floor: 'Ground floor', room: 'Living room' })
const [ground] = empty.floors
const [living] = ground.rooms

// All of it or nothing: a wrong step throws an `EditError` that says what is wrong.
const { house, warnings } = applyOps(empty, [
  { op: 'add', to: 'objects', item: { id: 'stove', type: 'fireplace', place: { room: living.id, against: 'north' } } },
  { op: 'add', to: 'objects', item: { id: 'sofa', type: 'sofa', place: { room: living.id, facing: 'stove' } } },
  { op: 'set', id: 'scene', time: 'evening', season: 'winter' },
])

assert.deepEqual(warnings, [])
assert.deepEqual(validateHouse(house), [])
assert.ok(clearArea(ground, living) > 50)
assert.match(planSheet(house, ground, 'Cabin').svg, /<svg/)
// The house before is still there.
assert.equal(empty.objects.length, 0)
```

`HouseStore` keeps a house with its steps to undo, and saves it where you want.

`trim` on a house, a room or an opening gives windows an interior surround (lined reveal, architraves, head, sill and apron) and doors and passages a matching frame on every side facing an enclosed room; `"none"` on a room or opening turns it off. The nearest word wins (opening, room, house), and houses without `trim` build identically to before.

## What is wrong, and where

`validateHouse` says in sentences why a file is no house. `checkHouse` says the same as data, and of a house that is one what
looks wrong: things in walls, materials there are not, and with `files` those that are missing. An editor finds the line by
`path`, which always leads to something that is in the file.

```js
import assert from 'node:assert/strict'
import { checkHouse, houseSchema } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const house = exampleHouse()
house.objects[0].surface = 'velvett'
const [warning] = checkHouse(house)
assert.equal(warning.severity, 'warning')
assert.deepEqual(warning.path, ['objects', 0, 'surface'])
// What it is about, to show only some: `WARNING_KINDS`. `warningLines` sums up a long list for an agent.
assert.equal(warning.kind, 'material')

// What is meant to be so, the thing says itself: a fern of one's own grows under the tree as a bush does.
const fern = { id: 'fern', type: 'custom', position: [6, 4.5], rotation: 0 }
house.objects.push({ ...fern, parts: [{ shape: 'cone', size: [0.8, 0.8, 0.9], surface: '#527d40' }] })
const [overlap] = checkHouse(house)
assert.match(overlap.message, /tree overlaps fern: move one of them/)
// Of two things that are in each other `id` is the one and `other` the second.
assert.deepEqual([overlap.id, overlap.other], ['tree', 'fern'])
house.objects.at(-1).as = 'bush'
assert.equal(checkHouse(house).length, 1)

delete house.floors[0].walls[0].thickness
const [error] = checkHouse(house)
assert.match(error.message, /thickness must be a number from 0.02 to 1.5 \(metres\), got nothing/)
// `path` ends at the wall: there is no thickness to point at.
assert.deepEqual([error.severity, error.path, error.field], ['error', ['floors', 0, 'walls', 0], 'thickness'])
assert.equal(error.id, house.floors[0].walls[0].id)

// For editors: every field, what may be in it and what it means.
assert.ok(houseSchema().$defs.wall.required.includes('thickness'))
```

There is no list of warnings that somebody has accepted. Where something is meant to be the way it is, the thing says what it
is, and the checks follow from that:

- `as: "bush"` on a `custom` piece is the catalog type it is. It shares that type's name, power and use, and its rules of
  placing: a plant of one's own stands in a hedge, a table of one's own has chairs under it, a wreath of one's own hangs on a
  door and swings with it. A staircase of one's own stands over the stairs from below, with a floor before its first step.
- `solid: false` is what takes no room: a beam under the roof, the cable of a lamp, flat stairs that only open the ceiling
  over a room. Nothing is checked against it, doors open through it, ways lead through it, and the camera of a film may go
  through it, though it still hides what is behind it. Of the thing itself only where it is: in a room of its floor, or
  outside on the plot. Nobody climbs it: a storey whose only stairs take no room has no way up.
- `group: "stadium"` on the stands, the roof and the pylons makes them one building, whose parts may touch and stand in each
  other. Against walls, doors and all other things each of them is checked as before.

A thing that becomes another one, by another `type` or another file in `from`, no longer says `as` and `solid` unless the
same change says them. Its `group` stays: it is where it was.

## A house in one file

`packHouse` makes a text of a house with everything it needs (`.haus`), to send it or to keep it; `unpackHouse` checks one and
gives the house back. Pictures are in it as data, never as addresses: a file from somewhere loads nothing.

```js
import assert from 'node:assert/strict'
import { packHouse, ParcelError, unpackHouse, withPictures } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const original = exampleHouse()
const house = { ...original, materials: { photo: { image: 'photos/wall.jpg', size: [2, 1] } } }
house.objects = house.objects.map((one, i) => (i ? one : { ...one, surface: 'photo' }))

// What it names has to be in it: pieces come in by `freezeHouse`, pictures like this.
// The second function converts pictures of a kind that no file takes, on a page with a canvas.
const load = async (name) => 'data:image/jpeg;base64,/9j/4AAQ'
const whole = await withPictures(house, load, async () => Promise.reject(new Error('no canvas')))
const text = packHouse({ name: 'With a photo', house: whole, original })
assert.deepEqual(unpackHouse(text).house.materials.photo.image, 'data:image/jpeg;base64,/9j/4AAQ')
assert.throws(() => unpackHouse('{}'), ParcelError)
```

## An agent works on it

`createTools` gives plain tools, as MCP describes them: a name, a description, a JSON Schema and a handler. The most
important one, `run`, runs a program on the house.

```js
import assert from 'node:assert/strict'
import { HouseStore, MATERIAL_NAMES } from 'formhouse'
import { createTools, systemPrompt } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'

const store = new HouseStore({ original: exampleHouse() })
const instructions = systemPrompt(store.house, { materials: MATERIAL_NAMES })
const tools = createTools(store, undefined, { materials: MATERIAL_NAMES })
assert.match(instructions, /The `run` tool/)

// What a model would write:
const run = tools.find((tool) => tool.name === 'run')
await run.handler({
  label: 'Light and a green door',
  code: `
    add('floorlamp', { id: 'lamp', room: 'room', on: true })
    set('front-door', { surface: '#2f6b45' })
    return house.get('room').objects`,
})
assert.ok(store.house.objects.some((object) => object.id === 'lamp'))

store.undo()
assert.ok(store.isOriginal)
```

Without a view, as here, the agent goes by the numbers. With one it also gets pictures.

A host with tools of its own takes the texts by themselves: `guides({ materials: MATERIAL_NAMES })` has the `format`, the
`edits` that `applyOps` takes, `placing`, the `catalog` of things, `parts`, `surfaces` and how to rebuild a `floorPlan`.

What only some wishes need is not in the prompt: it names the guides, and the agent reads one with `guide(name)` in a program.
One it does not name, for lack of room: `meant`, about what is meant to be so, is named by the notes after a change that may
be about it. `skills()` has all of them as data, each with the `name`, `description` and `body` of an
[Agent Skill](https://agentskills.io).

## Files beside the house

A picture on a wall, a sign, a rug: `materials` has it as a data URL, or by the name of a file. The library reads no files.
It says which ones a house names, and takes what is in them: the text of an SVG, the bytes of a photo, or a data URL. What a
name is relative to is your matter; the house you save keeps the name.

```js
import assert from 'node:assert/strict'
import { applyOps, fileProblems, filesOf, readFiles } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const start = exampleHouse()
start.materials.logo = { image: '../brand/logo.svg', size: [1.2, 0.4] }
start.materials.plan = { image: 'plans/ground.png', size: [12, 9] }
const { house } = applyOps(start, [
  { op: 'add', to: 'objects', item: { id: 'sign', type: 'picture', accent: 'logo', place: { room: 'room', against: 'north' } } },
  // A scanned plan under the floor, to draw over: two of its points in pixels, and where they are in metres.
  {
    op: 'add',
    to: 'underlays',
    item: {
      id: 'old-plan',
      surface: 'plan',
      floor: 'ground',
      picture: [1600, 1200],
      points: [[200, 1000], [1400, 1000]],
      onto: [[0, 0], [6, 0]],
    },
  },
])
assert.deepEqual(house.underlays[0].size, [8, 6])
assert.deepEqual(filesOf(house).map((file) => [file.name, file.uses[0].ids]), [
  ['../brand/logo.svg', ['sign']],
  ['plans/ground.png', ['old-plan']],
])

const disk = { '../brand/logo.svg': '<svg viewBox="0 0 3 1"><rect width="3" height="1" fill="#17324d"/></svg>' }
const files = await readFiles(house, async (name) => disk[name])
assert.deepEqual(fileProblems(house, files), ['material "plan": the file "plans/ground.png" is missing'])
```

### Pieces in files of their own

A piece made of parts can be a file, too: a small program in JavaScript or TypeScript with options and a
function that gives back its parts. Many houses can name it in `from`, each with `options` of its own. `fillProps` runs it in a sandbox and gives the house with its parts.
That one is for drawing, measuring and reading. The house you change, check and save keeps the names: handing the filled one to
`applyOps`, a store or `packHouse` is a type error, and `checkHouse` takes the written one with `props`.

```js
import assert from 'node:assert/strict'
import { checkHouse, editWithProps, freezeHouse, fillProps, objectSize, readFiles } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const disk = {
  'stool.prop.ts': `
import type { Dice, OptionsOf, Where } from 'formhouse/piece'
export const options = { width: { type: 'number', minimum: 0.3, maximum: 0.6, default: 0.4 } } as const
export default function stool(where: Where, dice: Dice, { width }: OptionsOf<typeof options>) {
  const top = part('top', { shape: 'cylinder', size: [width, width, 0.04], at: [0, 0, 0.41], surface: 'wood' })
  const leg = { shape: 'cylinder', size: [0.04, 0.04, 0.41], mirror: 'xy', surface: 'wood' } as const
  return { name: 'Stool', parts: [top, part('leg', { ...leg, at: [0.1, 0.1, 0], rotate: dice.between('leg', 0, 90) })] }
}`,
}
const read = (name) => disk[name]

// `applyOps` for a house with props: it places them as large as they are.
const stool = { id: 'stool', type: 'custom', from: 'stool.prop.ts', options: { width: 0.5 }, place: { next_to: 'table' } }
const { house } = await editWithProps(exampleHouse(), [{ op: 'add', to: 'objects', item: stool }], read)
assert.equal(house.objects.at(-1).parts, undefined)

const files = await readFiles(house, read)
const { house: full, problems, of } = await fillProps(house, files, { read })
assert.deepEqual(problems, [])
assert.deepEqual(objectSize(full.objects.at(-1)), [0.5, 0.5, 0.45])
// One that is missing or broken is an error at the thing that names it, and a plain box in the picture.
assert.deepEqual(checkHouse(house, { files, props: of }), [])

// Copies instead of names, for a house that goes to somebody else.
const { house: whole } = await freezeHouse(house, files, { read })
assert.equal(whole.objects.at(-1).recipe.values.width, 0.5)
```

Two stools of one file differ where `dice` decide something, each by its id or its `seed`. A piece can also `put` small things from
other files on itself: that is what `read` is for here. `checkProp(text)` runs one file by itself, for whoever edits it: its size, its
sliders, and what is wrong at which line. `propText` makes such a file from a piece that is in a house. More in [docs/props.md](docs/props.md).
A finished 3D model is named the same way (`from: 'sofa.glb'`), as a trial: [docs/models.md](docs/models.md).

**Several things that belong together**, such as the stands of a stadium, come out of one program that stays in the house: `rebuild(house, 'stadium', { options: { rows: 40 } })` makes them
again, and what was changed by hand stays. [docs/builds.md](docs/builds.md) has how.

**Over a hundred pieces come along** and need no file: sofa, armchair, tables, chair, bench, bed, wardrobe, shelf, desk, lamps and more. A `look` gives all
of them their colors, or says which files stand for them. [examples/gnome](examples/gnome) has a toadstool for an armchair.

```js
import assert from 'node:assert/strict'
import { fillProps, standardPiece } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const house = exampleHouse()
const floor = house.floors[0].id
house.objects = [{ id: 'my-chair', type: 'custom', from: 'chair', options: { back: 'rails' }, floor, position: [2, 2], rotation: 0 }]
house.look = { values: { wood: '#5b3f2a', fabric: '#b3261e' } }
const { house: full, problems } = await fillProps(house, {})
assert.deepEqual(problems, [])
assert.equal(full.objects[0].name, 'Chair')

// Its options, and its text to copy and change.
const { options, text } = await standardPiece('chair')
assert.deepEqual(options.properties.back.enum, ['slats', 'rails', 'panel', 'curved', 'padded'])
assert.match(text, /export default function chair/)
```

### Rooms that furnish themselves

`from: 'living'` on a room is enough: sofa, table, lamps and more are placed to fit its doors, windows and size, around what stands there already, and
one still gets from door to door. Another `seed` gives another arrangement. `bedroom`, `dining`, `study`, `children`, `kitchen` and `bath` come along, too.

```js
import assert from 'node:assert/strict'
import { editWithProps, fillProps } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const house = { ...exampleHouse(), objects: [] }
const [room] = house.floors[0].rooms
room.from = 'living'
room.options = { seats: 5 }
const read = () => null // files of your own, by name
const { house: full, problems } = await fillProps(house, {}, { read })
assert.deepEqual(problems, [])
assert.ok(full.objects.some(({ id }) => id === 'room.sofa'))

// Whoever takes something away or moves it changes only that.
const { house: next } = await editWithProps(house, [{ op: 'remove', id: 'room.sofa' }], read)
assert.deepEqual(next.floors[0].rooms[0].changes, { sofa: 'none' })
```

More, and how to write such a file: [docs/rooms.md](docs/rooms.md).

### Files on a page

```ts
import { fillProps, type House, HouseStore, type Props, readFiles } from 'formhouse'
import { createTools } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'
import { HouseView } from 'formhouse/view'

const store = new HouseStore({ original: exampleHouse() })
// Until they are read, and for those that are missing, there is a framed cross.
const view = new HouseView(document.querySelector<HTMLElement>('#house')!, store.house, { files: {} })
const read = async (name: string) => {
  const answer = await fetch(`/files?name=${encodeURIComponent(name)}`)
  return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null
}
// When a picture has changed, `setFiles` with that one is enough: it is new, nothing is built again.
let before: Props | undefined
const files = async (house: House) => {
  const found = await readFiles(house, read)
  // Only the props that are new are run.
  const filled = await fillProps(house, found, { before, read })
  // Somebody has changed the house since.
  if (house !== store.house) return found
  before = filled
  view.setHouse(filled.house)
  view.setFiles(found)
  return found
}
store.subscribe(files)
await files(store.house)

// The agent may name files, too, and hears what is wrong with them; its prompt has the same options: `files: true` for
// pictures, `props: true` for pieces.
const tools = createTools(store, view, { files, props: read })
```

With `furniture` (the person's own pieces) agents write pieces with options and keep them, without the house: several at
the same time, each its own. `pictures` lets them look at what they made:

```ts
import { Furniture, HouseStore, type Keep, MyPatterns } from 'formhouse'
import { createTools } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'
import { PiecePictures } from 'formhouse/view'

const store = new HouseStore({ original: exampleHouse() })
const storage: Keep = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
  keys: () => Object.keys(localStorage),
}
const [furniture, patterns] = [new Furniture(storage), new MyPatterns(storage)]
const sheets = new PiecePictures()
const tools = createTools(store, undefined, { furniture, patterns, pictures: (shots) => sheets.sheet(shots) })
// write_pattern, read_pattern; write_furniture, read_furniture, render_furniture; in a program: add('my-shelf', { options: { Width: 1.2 } })
```

A view that is handed no `files` takes a name as an address the browser loads.

An underlay shows on its floor (or on the plot, without `floor`) and from above, not from outside or in films, and no check,
area or printed plan counts it. `opacity`, `rotation`, `position`, `size` and `hidden` are its other fields.

Every file has a `kind`: `'picture'` for a photo, pattern or underlay, `'prop'` or `'room'` for a piece or room program,
`'look'` for a look file, and `'model'` for a finished 3D model (`.glb`). Each has its own entry in `filesOf` and `fileProblems`;
hosts only read the files named there.

## Does it fit through the door?

```js
import assert from 'node:assert/strict'
import { applyOps, checkMotion } from 'formhouse'
import { withTrack } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'

const { house } = applyOps(exampleHouse(), [
  { op: 'add', to: 'objects', item: { id: 'cupboard', type: 'wardrobe', position: [2, -3], size: [1.4, 0.6, 1.9] } },
])
const way = [{ turn: 90 }, { at: [2, 1.2], say: 'Lengthwise through the door' }]
const motion = withTrack(house, undefined, 'cupboard', way, 0, { without: ['table', 'chair'] })
const stuck = checkMotion(house, motion).filter((finding) => !finding.tight)
assert.deepEqual(stuck, [])
```

## A film of it

Camera moves from key to key, and what changes meanwhile: lamps, doors, the light of day, a roof that is lifted off. The
house itself stays as it is. An agent writes the same shots with `film()` in its programs; `readFilm` explains them.

```js
import assert from 'node:assert/strict'
import { checkFilm, rehearse } from 'formhouse'
import { filmGuide, readFilm } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'

const house = exampleHouse()
const film = readFilm(
  house,
  [
    [{ focus: 'house', from: 'south-west', height: 6 }, { orbit: 60, seconds: 8, say: 'Our garden house' }],
    { blend: 1, keys: [{ focus: 'house', from: 'above' }, { seconds: 4 }] },
  ],
  { things: [{ what: { kind: 'roof' }, shot: 2, after: 1, seconds: 2, to: { opacity: 0, up: 2 } }] },
)

// Where everything is at any second, without drawing anything …
const { seconds, eyeAt, wordsAt } = rehearse(house, film)
assert.equal(seconds, 8 + 4 - 1)
assert.ok(eyeAt(0, 0).at[2] > 5)
assert.equal(wordsAt(3), 'Our garden house')
// … and what is wrong with it: walls in the way, a camera that is too fast, changes nobody sees.
assert.deepEqual(checkFilm(rehearse(house, film)), [])
assert.match(filmGuide(), /^film\(shots/)
```

`HouseView` shows it in the place of the house, on a stage of its own; `view.sheet(film)` gives its keys as numbered stills.

A film can be **kept with the house** (`house.films`), as it was written and not as it was worked out. So it is read
anew against the house as it is: the camera goes along with a thing that has moved, and what stands in its way by then
is told.

```js
import assert from 'node:assert/strict'
import { inTheWay } from 'formhouse'
import { keepFilm, newlyInTheWay, tryKept } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'

const house = exampleHouse()
const shots = [[{ at: [1, 1, 1.6], look: 'north' }, { at: [3, 2, 1.6], seconds: 4 }]]
const { house: kept, id } = keepFilm(house, { shots }, 'Through the room')
assert.equal(id, 'through-the-room')
const [film] = kept.films
const { error, remarks } = tryKept(kept, film)
assert.deepEqual([error, remarks.filter(inTheWay)], [undefined, []])

// Somebody puts a wardrobe where the camera goes.
const wardrobe = { id: 'new', type: 'wardrobe', floor: 'ground', position: [2, 1.5], rotation: 0 }
const changed = { ...kept, objects: [...kept.objects, wardrobe] }
const [found] = newlyInTheWay(kept, changed, film).remarks
assert.deepEqual([found.kind, found.id], ['thing', 'new'])
```

An agent keeps one with `film(shots, { keep: 'Through the room' })`, plays it with `film('through-the-room')` and is
told when a change put something in its way. `stage.path` (a `CameraPath`) draws the way of a film's camera into the
house, coloured by what was found on it.

## A whole village

A **scenery** is a village grown from a few lines: a style, a seed, how many houses, the names of the ways.
The same file always gives the same place; one more house, or another seed for one plot, leaves all others where they are.
Every grown house is a `House` like any other.

```js
import assert from 'node:assert/strict'
import { checkScenery, describeScenery, growScenery, houseOf } from 'formhouse/scenery'

const scenery = {
  seed: 7, // another one is another place
  style: 'fachwerk', // or 'suburb', 'timber', 'coast', 'harbour', 'downtown', 'brownstone', 'log' … (`STYLES`), or one of your own
  options: { walls: 'white', pitch: 56 }, // what this style has to set; the rest is as usual
  // Or 'beach', 'heath', 'desert', 'snow'; metres a side, and how far the highest point is above the square
  ground: { kind: 'meadow', size: 340, hills: 4 },
  village: { houses: 40, ways: ['Mill Lane', 'Church Way'] },
  trees: 120,
  changes: { 'mill-lane-l3': { seed: 2 }, 'square-2': 'none' }, // another house here, none there
}
assert.deepEqual(checkScenery(scenery), [])
const { grown: village } = await growScenery(scenery)
assert.equal(village.houses.length, 40)
assert.equal(houseOf(village, 'square-1').name, 'Inn')
// Ways, plots and what is free, for an agent.
assert.match(describeScenery(village), /Mill Lane \(mill-lane\) leads/)

const [problem] = checkScenery({ style: 'fachwerk', village: { houses: 200 } })
assert.equal(problem.message, 'village: houses must be a whole number from 0 to 100, got 200')
```

**A style can be a program**, in TypeScript or JavaScript: it is called once for each plot and gives back a `House`. It runs in a
sandbox and reaches nothing but the plot and its dice. A house with errors, or one too large for its plot, becomes a plain one,
and you hear why.

```js
import assert from 'node:assert/strict'
import { growScenery, styleLines } from 'formhouse/scenery'

const cabins = `
import type { Dice, StylePlot } from 'formhouse/scenery'

export const room = { wide: [8, 11], deep: 12 } // metres: how large plots are

export default function cabin(plot: StylePlot, dice: Dice) {
  const [w, s, e, n] = [1, 1, plot.wide - 1, dice.between('deep', 6, 9)]
  const outline = [[w, s], [e, s], [e, n], [w, n]]
  const walls = outline.map((from, i) => ({
    id: 'wall-' + i, from, to: outline[(i + 1) % 4], thickness: 0.3, exterior: true, surface: 'planks',
    openings: i ? [] : [{ id: 'door', type: 'door', at: (e - w) / 2, width: 1, height: 2.1, sill: 0 }],
  }))
  return {
    version: 1, name: 'Cabin', materials: {}, objects: [],
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, plot.wide, plot.deep], zones: [] },
    floors: [{ id: 'ground', name: 'Ground', height: 2.6, walls, rooms: [
      { id: 'room', name: 'Room', outline, floor: 'planks', walls: 'planks' },
    ] }],
    roofs: [{ id: 'roof', type: 'gable', rect: [w, s, e, n], eaves: 2.75, pitch: dice.whole('pitch', 25, 45), ridge: 'y',
      overhang: plot.id === 'way-1-l1' ? 3 : 0.5, surface: 'planks:#5b4a3c', items: [] }],
  }
}`
const scenery = { style: 'cabins.style.ts', village: { houses: 12 } }
const { grown, problems, style } = await growScenery(scenery, { styleOf: (name) => (name === 'cabins.style.ts' ? cabins : undefined) })
assert.equal(grown.houses.length, 12)
assert.deepEqual(problems, [])
assert.match(styleLines(style)[0], /^way-1-l1 got a plain house: roof "roof" with its overhang reaches 2 m beyond/)
```

A style can have **options**, which a scenery sets and a host makes sliders from: `styleOptions` gives them as a JSON Schema, and
`SCENERY_SCHEMA` has the fields all sceneries share.

```js
import assert from 'node:assert/strict'
import { checkScenery, SCENERY_SCHEMA, styleOptions } from 'formhouse/scenery'

// By name for a style that comes along; of any other its text, with `export const options = { … }`.
const { schema } = await styleOptions('fachwerk')
const { type, minimum, maximum } = schema.properties.pitch
assert.deepEqual([type, minimum, maximum], ['integer', 40, 60])
assert.equal(SCENERY_SCHEMA.properties.ground.properties.size.default, 340)

const [problem] = checkScenery({ style: 'fachwerk', options: { pitch: 80 }, village: { houses: 12 } })
assert.deepEqual(problem.path, ['options', 'pitch'])
```

With `city` in the place of `village` it is a city: blocks of houses between straight avenues and streets. A whole way or a block may have another style, or be a park:

```js
import assert from 'node:assert/strict'
import { growScenery } from 'formhouse/scenery'

const { grown: city } = await growScenery({
  style: 'fachwerk',
  city: { avenues: ['Park Avenue', '5th Avenue', 'Madison Avenue'], streets: 4 },
  changes: { 'madison-avenue': { options: { walls: 'white' } }, 'block-1-1': 'none' },
})
assert.equal(city.city.blocks.find(({ id }) => id === 'block-1-1').is, 'park')
```

`buildScenery` draws it from outside, in some 30 meshes. Light and sky are yours.

```ts
import { DirectionalLight, HemisphereLight, Scene } from 'three'
import { growScenery, plotAt } from 'formhouse/scenery'
import { buildScenery, MaterialLibrary } from 'formhouse/three'

const { grown: village } = await growScenery({ style: 'fachwerk', village: { houses: 12 } })
if (!village) throw new Error('see problems')
const materials = new MaterialLibrary() // stays when the next place is built
const { group, dispose } = buildScenery(village, materials)
const scene = new Scene().add(group, new DirectionalLight(), new HemisphereLight())
// What was clicked: x is east, y is north, so the plan's y is three's -z.
console.log(scene.children.length, plotAt(village, [20, -8])?.id, dispose)
```

In the evening its windows light up, one after the other: `materials.darkness = darkness({ month: 6, hour: 21.5 })`, a number from 0 to 1 that may change with every picture (`darkness` is in `formhouse`).

Houses to be opened, taken apart or walked into are named: `buildScenery(village, materials, { apart: ['square-1'] })` builds that
one like a single house, with its rooms, and `apart.get('square-1')` in the result is its group, with every part under its id. All
others stay merged. `SceneryBuilder.build` takes the same option.

A house of a village is empty until somebody goes in. `growInsides` gives it rooms, stairs, inner doors and furniture in the look of the place; outside it stays the same:

```js
import assert from 'node:assert/strict'
import { growInsides, growScenery, houseOf } from 'formhouse/scenery'

const scenery = { style: 'fachwerk', village: { houses: 3 } }
const { grown: village } = await growScenery(scenery)
const { grown: open } = await growInsides(scenery, village, { ids: ['square-1'] })
assert.ok(houseOf(open, 'square-1').objects.some(({ id }) => id === 'living.sofa'))
```

**One house by itself** comes from the same styles, in a few lines that stand where a house file has its floors and walls:

```js
import assert from 'node:assert/strict'
import { checkHouse } from 'formhouse'
import { growHouse } from 'formhouse/scenery'

const lines = {
  from: 'timber', // the style; another `seed` is another house
  seed: 7,
  wishes: { bedrooms: 4, baths: 2, kitchen: 'back' },
  changes: { 'living.sofa': 'none', 'door-s': { surface: '#b3261e' } }, // by hand, by the ids in the house that was made
}
const { house: made, problems: remarks } = await growHouse(lines)
assert.deepEqual(remarks, [])
assert.ok(made.objects.some(({ id }) => id === 'kitchen.stove'))
assert.ok(checkHouse(made).every(({ severity }) => severity === 'warning'))
```

`made` is a `House` as any other: written in the place of the lines it is frozen. A wish the house has no place for is told in `problems`.
**An ordinary home** is planned from the wishes: `{ from: 'suburb', options: { kind: 'semi', area: 130 }, wishes: { bedrooms: 3 } }`, detached, semi-detached, terraced or a bungalow; what can't go together is an error at its field. More in [docs/house.md](docs/house.md).

An editor builds the place again after each change. A `SceneryBuilder` and a `SceneryMemory` keep the houses that stay the same, and
work in short steps, so the page doesn't stand still:

```ts
import { Scene } from 'three'
import { growScenery, SceneryMemory } from 'formhouse/scenery'
import { type BuiltScenery, MaterialLibrary, SceneryBuilder } from 'formhouse/three'

const scene = new Scene()
const memory = new SceneryMemory()
const builder = new SceneryBuilder(new MaterialLibrary())
let shown: BuiltScenery | undefined

/** `signal` stops it when the next change comes: it rejects, and the place before is still there. */
async function show(scenery: object, signal: AbortSignal) {
  const { grown } = await growScenery(scenery, { memory, signal })
  if (!grown) return
  const next = await builder.build(grown, { signal })
  if (shown) scene.remove(shown.group)
  shown?.dispose()
  shown = next
  scene.add(next.group)
}
await show({ style: 'timber', village: { houses: 24 } }, new AbortController().signal)
```

A **look** (`look: { values: { walls: 'brick' }, kinds: { bench: 'log.prop.ts' } }`) is heard by the style and by every piece in the houses, and a
house, a room or a thing can have its own. `changes` are what somebody has changed by hand, down to one part of one thing; they stay when the
place is made again. [docs/programs.md](docs/programs.md) has both.

**A place from a sentence**: `placeFrom` has a decision model say which style, layout, shops and colors fit it, and how often each. formhouse asks nobody itself: `decide` is yours, for instance
`client.decide` of [acp-web](https://github.com/phil65/acp-web). What came of some sentences is in [examples/places](examples/places), how it works in [docs/weights.md](docs/weights.md), and [this page](https://phil65.github.io/formhouse/) ([source](demo)) is there to try it.

```ts
import { type Decide, growScenery, placeFrom } from 'formhouse/scenery'

async function town(decide: Decide, signal?: AbortSignal) {
  const { scenery, look, weights } = await placeFrom('A gold rush town in a desert, abandoned for ten years', decide, { signal })
  console.log(weights.style, weights.layout, look.values) // { frontier: 100 } { 'main-street': 98 } …
  const { grown: another } = await growScenery({ ...scenery, seed: 2 }, { signal }) // without asking again
  return another
}
```

It is a trial: a later release may lay out the same file differently; `freezeScenery` keeps the houses as they are. [docs/scenery.md](docs/scenery.md) has the format and what may
come.

## On a page

```ts
import { HouseStore } from 'formhouse'
import { createTools } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'
import { HouseView } from 'formhouse/view'

const store = new HouseStore({ original: exampleHouse() })
const view = new HouseView(document.querySelector<HTMLElement>('#house')!, store.house)
store.subscribe(() => view.setHouse(store.house))

view.show({ view: 'ground' })
view.show({ focus: 'table' })
const picture = await view.capture({ view: 'outside', from: 'south' })
// From a place of its own: metres east, north and above the ground.
const inside = await view.capture({ at: [1, 1, 1.6], focus: 'table' })
// Off unless it is set: what was clicked or tapped, and the floor it is on; null for the ground and the sky.
view.onPick = (id, floor) => console.log(id, floor)

// The agent sees it, too, and the person its films.
const tools = createTools(store, view, { onFilms: (tries) => view.playFilm(tries.at(-1)!.film) })
```

`HouseView` only shows: turning, zooming, floors, things, pictures, ways through the house and films, which end at a
touch.

### Ways of looking

```ts
import { HouseView } from 'formhouse/view'
import { exampleHouse } from 'formhouse/example'

const view = new HouseView(document.querySelector<HTMLElement>('#house')!, exampleHouse())

view.show({ view: 'outside', from: 'north-east' }) // from a side, a corner or "above"
view.show({ mode: 'dollhouse' }) // at a slant into the rooms, in quarter turns: view.turn(1)
view.show({ mode: 'plan' }) // from above, with the names and sizes of the rooms
view.show({ mode: 'walk', focus: 'room' }) // stands in this room, at eye level
view.focus() // the keys are for the view now
view.leave() // as before the walk; the Escape key does it, too

// Or the person chooses where to stand: a figure at the pointer, the next click or tap sets it down.
view.placing = true
view.onDrop = (landed) => console.log(landed ? 'on the way down' : "nobody can stand there; it's still in hand")

view.onMode = (mode) => console.log(mode) // for your buttons
view.onView = (floor) => console.log(floor) // also when somebody has walked up the stairs
```

A mode stays until another one is shown; `view.mode` says which it is, and `free` is the usual one. For a button there is
`view.setMode('plan')`: it keeps what is on view, while `show({ mode: 'plan' })` goes from outside to a floor. In the walk one goes
with the arrows or W, A, S, D, turns the head by dragging or with Q and E, and a tap on the floor or on stairs leads there.
Doors let through. In the other modes + and − come closer and go away, and the arrows turn the house or change the floor. The
keys count only while the view has the focus, so nobody's typing beside it moves the house. For a figure that is pulled out
of a button there are `view.aim(event)` and `view.drop(event)`. Who has asked for less motion is there without a flight.

There are no buttons and no texts in it but the names of the rooms, which the page may style (`.room-names`).

A viewer that selects and drags builds on `Stage`, which has the scene, and takes `Cameras` for all of the above:
`cameras.tick()` before every picture, `stage.show(cameras.look)` in `cameras.onLook`, and `cameras.held = true` while the
pointer means something else. A `Projector` shows films in the place of the house, `Pace` draws coarser on slow machines as
long as the picture moves, `RoomNames` writes on a plan.

A renderer of your own, also without a page, takes the parts from `formhouse/three`: `buildStructure(house, view, materials)`,
`buildObject` with `placeObject(house, object, group)` for where it stands, and for the camera
`poseOf(house, resolve(house, target), aspect, (id) => boundsOf(scene, id))`.

### On a stage of your own

With its own camera, light and figures, a stage takes the house and what the house knows about places:

```ts
import { Scene } from 'three'
import { standFor } from 'formhouse'
import { exampleHouse } from 'formhouse/example'
import { buildStructure, leafOf, MaterialLibrary, roomBox } from 'formhouse/three'

const house = exampleHouse()
// Glass and metal mirror `scene.environment`, not a sky that comes along.
const materials = new MaterialLibrary(house, undefined, { reflections: false })
const structure = buildStructure(house, 'outside', materials)
const scene = new Scene().add(structure)

// Any door, from 0 (shut) to 1 (wide open): it turns on its hinge, slides behind its other pane or goes up under the ceiling.
const door = leafOf(structure, 'front-door')
door?.open(0.8)

// Before the door, in front of a thing or in the middle of a room: a point of the plan, the floor and its height there.
const guest = standFor(house, 'front-door', 1.2)
if (guest) console.log(guest.position, guest.height, guest.facing)
console.log(roomBox(house, 'room'), scene.children.length)
```

`leafOf` finds the part of a door that moves: call it once and keep it, `open` is for every picture. Its `kind` is `turns`, `slides` or
`lifts`, its `object` what is moved; windows and passages have none. A door that nobody opens stands as the house has it.
A wardrobe may stand behind it: `door.open(door.reach(house))` opens it only as far as it goes, and `opensTo(house, 'front-door')` says without
a picture how far that is and what it meets there.
Doors, drawers and lids of furniture are leaves, too: `leafOf(scene, 'wardrobe', 'left door')`, and `leavesIn(object)` are all of
one thing, each with its `name`. In a file they are parts with a [`joint`](docs/props.md#doors-drawers-lids).
`frontOf(rotation)` and `middleIn(outline)` are what `standFor` goes by. `formhouse/package.json` can be imported for its version.

How a figure gets there is the house's to know, too: `findWay` goes around the furniture, through doors and over stairs.

```js
import assert from 'node:assert/strict'
import { findWay } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

// From a point of the garden to a thing. Rooms, zones and doors are places as well, by their ids.
const way = findWay(exampleHouse(), { position: [2, -4], floor: undefined }, 'table')
if ('why' in way) throw new Error(way.why)
// After 4.04 m one is in the doorway: time to have it open.
assert.deepEqual(way.doors, [{ id: 'front-door', at: 4.04 }])
// Straight from point to point, each with its storey (none outside) and the height of the feet.
assert.deepEqual(way.points.at(-1), { position: [0.95, 1.05], floor: 'ground', height: 0.15 })
console.log(way.length, way.facing)
```

It knows no time and no figure: the pace and what the legs do are the stage's. Without a way `why` says what is in it. It takes about 0.1 s,
so ask once while planning, not for each picture. Shut doors don't stop it, chairs are put aside, and it ends in front of a thing, not on it.

The camera is the stage's, too, but formhouse knows what stands in its way. `checkWay` takes where it was at which second, and
what was open or away meanwhile: plain data, so a page can send it to where the agent is told.

```js
import assert from 'node:assert/strict'
import { checkWay } from 'formhouse'
import { remarkText } from 'formhouse/agent'
import { exampleHouse } from 'formhouse/example'

const house = exampleHouse()
// From the garden into the room in six seconds, looking north: `at` is [east, north, height above the ground].
const samples = Array.from({ length: 121 }, (_, i) => ({ time: i / 20, at: [2, -4 + i / 20, 1.6], yaw: 0, pitch: 0 }))
const [found] = checkWay(house, samples)
assert.deepEqual([found.kind, found.id], ['door', 'front-door'])
assert.match(remarkText(house, found, []), /goes through the door front-door, which is shut then/)

// It opens before the camera gets there; a roof that was lifted off would be in `away: [{ id: 'roof', from: 1, until: 4 }]`.
const doors = [
  { id: 'front-door', time: 1, open: 0 },
  { id: 'front-door', time: 2.5, open: 1 },
]
assert.deepEqual(checkWay(house, samples, { doors }), [])
```

A sample every 0.05 seconds is best, and more than 0.1 makes jerks of what is none. `cut: true` on a sample says that a new shot
begins with it. Of a camera in three.js, with the house where it was built, `at` is `[x, -z, y]` of its position, and with
`d = camera.getWorldDirection(new Vector3())` its `yaw` is `Math.atan2(d.x, -d.z)` and its `pitch` `Math.atan2(d.y, Math.hypot(d.x, d.z))`.
The remarks are those of `checkFilm` that need no film, and `door`: a door less than a quarter open, or a garage door that
hangs lower than the camera.

### Built before one's eyes

A house knows the order in which it would be built: slab, walls, windows and doors and the stairs of each storey from the
bottom, the roofs, what is fixed to the house outside, cables, what stands inside, the garden last. Within each of these it goes
around the house or from the front door inwards, never by the order of the file. It is worked out, not stored, and it knows no
seconds: every thing has the share of the whole from which on it is there. Take it from the house that is drawn, filled as that one
is (`fillProps`): the things of a room that furnishes itself are only in the filled house, and a piece from a file that says no
size counts as half a metre wide until it is filled, which can decide whether it is at the wall.

```js
import assert from 'node:assert/strict'
import { buildOrder } from 'formhouse'
import { exampleHouse } from 'formhouse/example'

const order = buildOrder(exampleHouse())
assert.deepEqual(
  order.slice(0, 7).map(({ step, id }) => `${step} ${id}`),
  ['slab room', 'walls south', 'walls east', 'walls north', 'walls west', 'openings front-door', 'openings window'],
)
assert.deepEqual([order[0].at, order.at(-1).at], [2 / 22, 1])
```

In three.js, `showBuilt` from `formhouse/three` shows of what was built exactly what is there by a share of that order:

```ts
import { Group } from 'three'
import { buildOrder } from 'formhouse'
import { exampleHouse } from 'formhouse/example'
import { buildObject, buildStructure, MaterialLibrary, placeObject, showBuilt } from 'formhouse/three'
import type { Stage } from 'formhouse/view'

const house = exampleHouse()
const order = buildOrder(house)
const materials = new MaterialLibrary(house)
const built = new Group().add(buildStructure(house, 'outside', materials))
for (const object of house.objects) {
  const group = buildObject(object, materials, house.scene)
  placeObject(house, object, group)
  built.add(group)
}
const isThere = (id: string) => built.getObjectByName(id)?.children[0]?.visible

// Halfway the walls stand with the door in them; the window, the roof and the table are still to come.
showBuilt(built, order, 0.5)
console.log(isThere('west'), isThere('front-door'), isThere('window'), isThere('roof'), isThere('table'))
showBuilt(built, order, 1)
// The picture depends on the number alone: back at 0.5 it is the one of before.
showBuilt(built, order, 0.5)

// On a `Stage`, before each picture. With the real sun a storey that is cut open has the shadows of the whole house, which
// the stage would only build with its next picture, all of it there: `structure()` has it built before.
function showOn(stage: Stage, share: number): void {
  stage.structure()
  showBuilt(stage.scene, order, share)
  stage.shade()
}
```

`showBuilt(built, order, share)` is for every picture: it finds the things by the id and kind they were built with, anywhere in what
it is given, and sets `visible` of their meshes alone. The groups stay the host's, so what a view has put away stays away, and a
film is not touched. Lamps shine as before, also those of a room that isn't there yet. What was built after the last call is all
there: on a `Stage` call it after `build` and `show`, with `stage.structure()` before it and `stage.shade()` after it, as above.
`boundsOf` finds of a thing only what is there by then, and what is not there is in the way of no look (`stage.hidden`) and of
no click (`stage.hit`). A host with a clock of its own gives each step another `at`: `step` says which work it is
(`HOUSE_WORK`), `floor` on which storey.

- **A piece** has `partOrder(object)`, its parts as its file gave them back, what it puts on itself after its own. Built as
  always its parts are one mesh for each material: `buildInParts(object, materials, scene)` builds a group for each name,
  and with all of them there it is the same picture, to the grain of its wood. Nothing of it opens. A finished
  model (`from: "sofa.glb"`) has no parts and comes as a whole.
- **A place** has `growthOrder(grown)` from `formhouse/scenery`: a way before the first house at it, the houses as the layout
  gave out their plots (around the square, then by the way to walk from it; a hill town from its gate as well), then what
  stands outside and the trees. Houses come one by one where they were built `apart`, and so do the things outside that are
  named there; all others are merged into few meshes with the ways and the trees, and stand from the start.

## Other languages

Everything speaks English unless it is handed other texts: `names(house, GERMAN)`, `planSheet(house, floor, title, GERMAN)`,
`systemPrompt(house, { examples: GERMAN_EXAMPLES })` with `formhouse/de`. `inGerman(house)` names the rooms and things of a house from a style. The agent answers in the language it is spoken to.
A house may have names in any language; the guesses about devices and rooms know English and German ones.

## License

MIT
