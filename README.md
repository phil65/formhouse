# formhouse

Houses as data, for people and for agents: rooms, walls, windows, roofs, stairs, furniture, a garden, and the cables in
the walls. TypeScript, three.js for the pictures.

- **A plain JSON format** with a strict check. What doesn't fit together (a sofa in the wall, a window wider than its
  wall) is said in words, with what to do about it.
- **Editing that thinks along**: a place can be words ("against the north wall of the living room, facing the fire"),
  walls take their rooms along, stairs open the floor above them, cables find their way around doors.
- **It looks like a house**: walls with real openings, roofs that join, some 70 kinds of furniture, computed textures,
  sun and shadows by month and hour. Any piece can also be described by its parts.
- **Tools for an agent**: it writes small programs that run in a sandbox ([psychoscript](https://github.com/phil65/psychoscript)),
  all or nothing, and looks at pictures of what it did.
- **Answers about a real house**: areas, floor plans to print, circuits and what may hang on them, and whether the sofa
  gets up the stairs.

```bash
npm install formhouse three
```

`three` is only needed for the entries that draw. Metres and degrees everywhere; x is east, y is north, z is up.

| Entry | What is in it | Needs |
| --- | --- | --- |
| `formhouse` | format, checks, edits, undo, places, stairs, plans, cables, circuits, ways, films | nothing |
| `formhouse/agent` | tools, prompts and guides for an agent | nothing |
| `formhouse/three` | a house as three.js objects | `three` |
| `formhouse/view` | a house on a page, and pictures of it | `three`, a browser |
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

// The agent sees it, too, and the person its films.
const tools = createTools(store, view, { onFilms: (tries) => view.playFilm(tries.at(-1)!.film) })
```

`HouseView` only shows: turning, zooming, floors, things, pictures, ways through the house and films, which end at a
touch. A viewer that selects and drags builds on `Stage`, which has the scene and leaves the camera and the pointer to
you; a `Projector` shows films in its place.

## Other languages

Everything speaks English unless it is handed other texts: `names(house, GERMAN)`, `planSheet(house, floor, title, GERMAN)`,
`systemPrompt(house, { examples: GERMAN_EXAMPLES })` with `formhouse/de`. The agent answers in the language it is spoken to.
A house may have names in any language; the guesses about devices and rooms know English and German ones.

## License

MIT
