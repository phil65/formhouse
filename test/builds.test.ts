import { describe, expect, test } from 'bun:test'
import { applyOps, BuildError, type House, type HouseObject, rebuild, thingsOfBuild, validateHouse } from '../src/index'
import { blankHouse } from '../src/house/blank'
import { changesOver } from '../src/house/changes'
import { anchorOf } from '../src/house/lines'
import type { P3 } from '../src/house/schema'
import { HouseStore } from '../src/house/store'

const STADIUM = `export const options = {
  rows: { type: 'integer', minimum: 2, maximum: 40, default: 10 },
  seats: { type: 'string', format: 'color', default: '#f2cf1d' },
  kiosk: { type: 'boolean', default: true },
} as const
const ROW = 0.8
export default function stadium(set, dice) {
  const deep = set.rows * ROW
  const stand = (name: string, y: number, rotation: number) => thing(name, {
    at: [0, y], rotation,
    parts: [
      { name: 'steps', shape: 'box', size: [30, deep, 2], surface: 'concrete' },
      ...Array.from({ length: set.rows }, (_, i) => ({ name: 'row-' + (i + 1), shape: 'box', size: [30, 0.4, 0.4], at: [0, i * ROW - deep / 2 + 0.4, 2], surface: set.seats })),
    ],
  })
  return { things: [
    stand('north', 20 + deep / 2, 0), stand('south', -20 - deep / 2, 180),
    thing('mast', { at: [18, 20 + deep], parts: [{ name: 'pole', shape: 'cylinder', size: [0.4, 0.4, 20], surface: 'steel' }] }),
    set.kiosk && thing('kiosk', { type: 'bench', at: [-20, 0] }),
  ] }
}`
const blank = (): House => blankHouse('Ground', { floor: 'Ground floor', room: 'Room' })
const built = async (more: object = {}) => (await rebuild(blank(), 'stadium', { code: STADIUM, ...more })).house
const at = (house: House, name: string): HouseObject => house.objects.find(({ id }) => id === `stadium.${name}`)!
const edit = (house: House, ...ops: object[]) => applyOps(house, ops).house
const partIn = (one: HouseObject, name: string) => one.parts!.find((part) => part.name === name)

describe('a build', () => {
  test('is things of the house, its program and what can be set', async () => {
    const { house, build, things, problems } = await rebuild(blank(), 'stadium', { code: STADIUM })
    expect(problems).toEqual([])
    expect(validateHouse(house)).toEqual([])
    expect(things).toEqual(['stadium.north', 'stadium.south', 'stadium.mast', 'stadium.kiosk'])
    expect(house.objects.map(({ id }) => id)).toEqual(things)
    expect(at(house, 'north')).toMatchObject({ position: [0, 24], group: 'stadium', type: 'custom' })
    expect(build).toMatchObject({ id: 'stadium', from: 'stadium.build.ts' })
    expect(build.controls.map(({ name, value }) => [name, value])).toEqual([['rows', 10], ['seats', '#f2cf1d'], ['kiosk', true]]) // prettier-ignore
    expect(house.sources).toEqual({ 'stadium.build.ts': STADIUM })
    // A file has all of it, and nothing has to run when it is opened.
    expect(JSON.parse(JSON.stringify(house))).toEqual(house)
  })

  test('is made again with other options, and the others stay', async () => {
    const red = (await rebuild(await built(), 'stadium', { options: { seats: '#cc2222' } })).house
    const { house, build } = await rebuild(red, 'stadium', { options: { rows: 20 } })
    expect(at(house, 'north').parts).toHaveLength(21)
    expect(partIn(at(house, 'north'), 'row-20')!.surface).toBe('#cc2222')
    expect(build.options).toEqual({ rows: 20, seats: '#cc2222' })
    const back = await rebuild(house, 'stadium', { options: { rows: null, seats: null } })
    expect(back.house).toEqual(await built())
  })

  test('has arcPoints and offset, unless its program has names of its own like that', async () => {
    const board = (outline: string, top = '') =>
      `${top}\nexport default () => ({ things: [thing('board', { parts: [{ shape: 'outline', outline: ${outline}, thick: 0.1, surface: 'wood' }] })] })`
    const { house } = await rebuild(blank(), 'sign', { code: board('offset(arcPoints({ radius: 1, steps: 8 }), 0.1)') })
    expect(house.objects[0]!.parts![0]!.outline).toHaveLength(8)
    const own = await rebuild(blank(), 'sign', { code: board('[[0, 0], [offset, 0], [0, 1]]', 'const offset = 0.5') })
    expect(own.house.objects[0]!.parts![0]!.outline![1]).toEqual([0.5, 0])
  })

  test('stands and is turned where it is said', async () => {
    const house = await built({ position: [100, 50], rotation: 90 })
    expect(at(house, 'north')).toMatchObject({ position: [76, 50], rotation: 90 })
    const { house: next } = await rebuild(house, 'stadium', { position: [0, 0], rotation: 0 })
    expect(at(next, 'north')).toEqual(at(await built(), 'north'))
  })
})

describe('changes by hand', () => {
  test('stay when it is made again: moved, painted, taken away', async () => {
    const start = await built()
    const seat = at(start, 'north').parts!.map((part) => (part.name === 'row-3' ? { ...part, surface: '#ffffff' } : part)) // prettier-ignore
    const hand = edit(
      start,
      { op: 'set', id: 'stadium.mast', item: { position: [20, 29], name: 'The mast' } },
      { op: 'set', id: 'stadium.north', item: { parts: seat } },
      { op: 'remove', id: 'stadium.kiosk' },
    )
    const { house, problems, waiting } = await rebuild(hand, 'stadium', { options: { rows: 20 } })
    expect([problems, waiting]).toEqual([[], []])
    // It was made at [18, 28] and is made at [18, 36] now: 2 m to the east and 1 m to the north of that.
    expect(at(house, 'mast')).toMatchObject({ position: [20, 37], name: 'The mast' })
    expect(partIn(at(house, 'north'), 'row-3')!.surface).toBe('#ffffff')
    expect(partIn(at(house, 'north'), 'row-4')!.surface).toBe('#f2cf1d')
    expect(at(house, 'kiosk')).toBeUndefined()
    // And once more: nothing gets added up.
    const again = await rebuild(house, 'stadium', { options: { rows: 10 } })
    expect(again.house).toEqual({ ...hand, builds: again.house.builds!, objects: expect.any(Array) as never })
    expect(at(again.house, 'mast').position).toEqual([20, 29])
  })

  test('go with a build that is turned', async () => {
    const hand = edit(await built(), { op: 'set', id: 'stadium.mast', item: { position: [20, 28] } })
    const { house } = await rebuild(hand, 'stadium', { rotation: 90 })
    expect(at(house, 'mast').position).toEqual([-28, 20])
    const { house: back } = await rebuild(house, 'stadium', { rotation: 0 })
    expect(at(back, 'mast').position).toEqual([20, 28])
  })

  test('wait for a thing or a part that is not there, and count again when it is', async () => {
    const start = await built()
    const parts = at(start, 'north').parts!.map((part) => (part.name === 'row-9' ? { ...part, surface: '#ffffff' } : part)) // prettier-ignore
    const hand = edit(
      start,
      { op: 'set', id: 'stadium.north', item: { parts } },
      { op: 'set', id: 'stadium.kiosk', item: { surface: 'red' } },
    )
    const less = await rebuild(hand, 'stadium', { options: { rows: 5, kiosk: false } })
    expect(less.waiting.toSorted()).toEqual(['kiosk', 'north.row-9'])
    expect(less.gone).toEqual(['stadium.kiosk'])
    expect(less.build.changes).toEqual({ north: { changes: { 'row-9': { surface: '#ffffff' } } }, kiosk: { surface: 'red' } }) // prettier-ignore
    // Also over another change in between.
    const between = edit(less.house, { op: 'set', id: 'stadium.north', item: { name: 'North' } })
    const more = await rebuild(between, 'stadium', { options: { rows: 12, kiosk: true } })
    expect(partIn(at(more.house, 'north'), 'row-9')!.surface).toBe('#ffffff')
    expect(at(more.house, 'north').name).toBe('North')
    expect(at(more.house, 'kiosk').surface).toBe('red')
    expect([more.waiting, more.build.changes]).toEqual([[], undefined])
  })

  test('other parts altogether stay, and the rest is made again', async () => {
    const parts = [
      { name: 'hill', shape: 'box' as const, size: [30, 8, 3] as [number, number, number], surface: 'grass' },
    ]
    const hand = edit(await built(), { op: 'set', id: 'stadium.north', item: { parts } })
    const { house } = await rebuild(hand, 'stadium', { options: { rows: 20 } })
    expect(at(house, 'north').parts).toEqual(parts)
    expect(at(house, 'south').parts).toHaveLength(21)
  })

  test('what stood on something that is not made any more comes down', async () => {
    const table = `export const options = { table: { type: 'boolean', default: true } } as const
export default ({ table }) => ({ things: [thing(table ? 'table' : 'bench', { type: table ? 'table' : 'bench' }), thing('cup', { at: [0, 2], parts: [{ name: 'cup', shape: 'cylinder', size: [0.1, 0.1, 0.1], surface: 'red' }] })] })`
    const { house: start } = await rebuild(blank(), 'a', { code: table })
    const hand = edit(start, { op: 'set', id: 'a.cup', item: { position: [0, 0], stands: 'a.table' } })
    const { house, problems } = await rebuild(hand, 'a', { options: { table: false } })
    expect(problems).toEqual(['a.cup stood on something that is not there any more: it stands on the floor now'])
    expect(house.objects.find(({ id }) => id === 'a.cup')).not.toHaveProperty('stands')
  })

  test('stay with another program, too', async () => {
    const hand = edit(await built(), { op: 'set', id: 'stadium.mast', item: { position: [20, 28] } })
    const { house } = await rebuild(hand, 'stadium', { code: STADIUM.replace('const ROW = 0.8', 'const ROW = 1') })
    expect(at(house, 'mast').position).toEqual([20, 30])
    expect(house.sources!['stadium.build.ts']).toContain('const ROW = 1')
  })
})

describe('in a house', () => {
  test('things of others stay as they are, and undo takes it back in one step', async () => {
    const store = new HouseStore({ original: edit(blank(), { op: 'add', to: 'objects', item: { type: 'tree', id: 'oak', position: [40, 40] } }) }) // prettier-ignore
    const { house } = await rebuild(store.house, 'stadium', { code: STADIUM })
    store.commit(house, 'a stadium')
    expect(store.house.objects.find(({ id }) => id === 'oak')).toEqual(store.original.objects[0]!)
    store.undo()
    expect(store.house.builds).toBeUndefined()
  })

  test('what somebody has put on one of its things goes along, and comes down when that is gone', async () => {
    const hand = edit(await built(), { op: 'add', to: 'objects', item: { type: 'candles', id: 'light', stands: 'stadium.kiosk', position: [-20, 0] } }) // prettier-ignore
    const light = (house: House) => house.objects.find(({ id }) => id === 'light')!
    const { house, changed } = await rebuild(hand, 'stadium', { position: [5, 3] })
    expect([light(house).position, light(house).stands, changed]).toEqual([[-15, 3], 'stadium.kiosk', ['light']])
    const { house: none } = await rebuild(house, 'stadium', { options: { kiosk: false } })
    expect(light(none)).toMatchObject({ position: [-15, 3] })
    expect(light(none).stands).toBeUndefined()
    // The house that was given is as it was.
    expect(light(hand).position).toEqual([-20, 0])
  })

  test('one of which nothing is left is gone, with its program', async () => {
    const house = await built()
    const rest = edit(house, ...house.objects.slice(1).map(({ id }) => ({ op: 'remove', id })))
    expect(rest.builds).toHaveLength(1)
    const none = edit(rest, { op: 'remove', id: 'stadium.north' })
    expect([none.builds, none.sources]).toEqual([undefined, undefined])
  })

  test('goes with its floor', async () => {
    const start = edit(blank(), { op: 'add', to: 'floors', item: { id: 'attic', name: 'Attic', height: 2.4 } })
    const { house } = await rebuild(start, 'stadium', { code: STADIUM, floor: 'attic', options: { rows: 2 } })
    expect(at(house, 'north').floor).toBe('attic')
    expect(edit(house, { op: 'remove', id: 'attic' })).toEqual(blank())
  })

  test('a file with a damaged one is refused', async () => {
    const house = await built()
    const [build] = house.builds!
    const wrongIn = (more: object) => validateHouse({ ...house, builds: [{ ...build!, ...more }] })
    expect(wrongIn({ controls: [{ name: 'rows', kind: 'number', value: 3 }] })[0]).toContain('controls')
    expect(wrongIn({ from: 'other.build.ts' })[0]).toContain('no program "other.build.ts"')
    expect(wrongIn({ id: 'room-1' })[0]).toContain('already in use')
    expect(wrongIn({ changes: 3 })[0]).toContain('changes')
  })

  test('a second one takes the program of the first, and a change of it goes for both', async () => {
    const { house } = await rebuild(await built(), 'small', {
      like: 'stadium',
      options: { rows: 4 },
      position: [90, 0],
    })
    expect(Object.keys(house.sources!)).toEqual(['stadium.build.ts'])
    expect(house.objects.find(({ id }) => id === 'small.north')!.parts).toHaveLength(5)
    const { house: next, things } = await rebuild(house, 'stadium', { code: STADIUM.replace("'concrete'", "'brick'") })
    expect(things).toContain('small.north')
    for (const id of ['small.north', 'stadium.north'])
      expect(
        partIn(
          next.objects.find((one) => one.id === id)!,
          'steps',
        )!.surface,
      ).toBe('brick')
    expect(next.builds!.map(({ options }) => options)).toEqual([undefined, { rows: 4 }])
  })
})

describe('what is wrong is said, and nothing has changed', () => {
  const wrong = async (work: Promise<unknown>) => {
    const error = await work.then(
      () => undefined,
      (one: unknown) => one,
    )
    expect(error).toBeInstanceOf(BuildError)
    return (error as Error).message
  }
  const program = (body: string) => `export default function (set, dice) {\n${body}\n}`
  const made = (body: string) => wrong(rebuild(blank(), 'a', { code: program(body) }))

  test('in its program, with the line', async () => {
    expect(await made('return { things: [thing("x", { at: [0, 0], parts: [{ shape: "bax", surface: "red" }] })] }')).toMatch(/line 2.*thing "x".*shape/) // prettier-ignore
    expect(await made('const a = 1\nreturn { things: [thing("x", { place: "north" })] }')).toContain('line 3')
    expect(await made('return { things: [thing("x", { type: "chair" }), thing("x", { type: "chair" })] }')).toContain('already') // prettier-ignore
    expect(await made('return { things: [] }')).toContain('makes no things')
    expect(await made('return [1]')).toContain('things: [thing(')
    expect(await made('add("chair", {})')).toContain('knows nothing of the house')
    expect(await made('while (true) {}')).toContain('no end')
    expect(await wrong(rebuild(blank(), 'a', { code: 'const x = 1' }))).toContain('export default function (set, dice)')
  }, 20_000)

  test('in what is asked', async () => {
    const house = await built()
    expect(await wrong(rebuild(house, 'stadium', { options: { rows: 99 } }))).toContain('2 to 40')
    expect(await wrong(rebuild(house, 'stadium', { options: { row: 9 } }))).toContain('did you mean "rows"')
    expect(await wrong(rebuild(house, 'arena', { options: { rows: 9 } }))).toContain('there is stadium')
    expect(await wrong(rebuild(house, 'room-1', { code: STADIUM }))).toContain('already')
    expect(await wrong(rebuild(house, 'stadium', { floor: 'attic' }))).toContain('no floor "attic"')
  })

  test('a thing that was made and not given back is told', async () => {
    const code = program('thing("y", { type: "chair" })\nreturn { things: [thing("x", { type: "chair" })] }')
    const { problems } = await rebuild(blank(), 'a', { code })
    expect(problems).toEqual([expect.stringMatching(/"y" \(line 2\) is made but not given back/)])
  })
})

describe('what a review found', () => {
  const program = (options: string, body: string) =>
    `export const options = ${options} as const\nexport default function (set, dice) {\n${body}\n}`
  const SWITCH = "{ on: { type: 'boolean', default: true } }"
  const box = (more = '') => `[{ name: 'body', shape: 'box', size: [1, 1, 1], surface: 'wood'${more} }]`
  const make = async (code: string, house = blank()) => (await rebuild(house, 'a', { code })).house
  const one = (house: House, id: string) => house.objects.find((thing) => thing.id === id)!

  test('a thing of others is theirs, whatever it is called', async () => {
    const house = edit(await built(), { op: 'add', to: 'objects', item: { type: 'tree', id: 'stadium.oak', position: [60, 60] } }) // prettier-ignore
    expect(thingsOfBuild(house, house.builds![0]!).map(({ id }) => id)).not.toContain('stadium.oak')
    const rest = edit(house, ...thingsOfBuild(house, house.builds![0]!).map(({ id }) => ({ op: 'remove', id })))
    expect(rest.builds).toBeUndefined()
    expect(one(rest, 'stadium.oak')).toBeDefined()
    expect(one((await rebuild(house, 'stadium', { options: { rows: 4 } })).house, 'stadium.oak').position).toEqual([60, 60]) // prettier-ignore
  })

  test('a program that does not run any more takes no change by hand away, unless one says so', async () => {
    const hand = edit(await built(), { op: 'set', id: 'stadium.mast', item: { name: 'Mine' } })
    const broken = { ...hand, sources: { 'stadium.build.ts': 'export default () => { throw new Error("gone") }' } }
    const work = rebuild(broken, 'stadium', { code: STADIUM })
    await expect(work).rejects.toThrow(/nobody can tell what was changed by hand.*gone.*fresh: true/)
    const { house } = await rebuild(broken, 'stadium', { code: STADIUM, fresh: true })
    expect(at(house, 'mast').name).toBeUndefined()
    expect(at((await rebuild(hand, 'stadium', { fresh: true })).house, 'mast').name).toBeUndefined()
  })

  test('one on another of the same program moves once', async () => {
    const code = (x: number) => program('{}', `return { things: [thing('table', { type: 'table', at: [${x}, 0] }), thing('cup', { at: [${x}, 3], parts: ${box()} })] }`) // prettier-ignore
    const two = (await rebuild(await make(code(0)), 'b', { like: 'a', position: [20, 0] })).house
    const hand = edit(two, { op: 'set', id: 'b.cup', item: { position: [0, 0], stands: 'a.table' } })
    const { house } = await rebuild(hand, 'a', { code: code(2) })
    expect(one(house, 'a.table').position).toEqual([2, 0])
    expect(one(house, 'b.cup')).toMatchObject({ position: [2, 0], stands: 'a.table' })
  })

  test('thousands of parts without names are named at once', async () => {
    const code = program('{}', "return { things: [0, 1, 2, 3].map((n) => thing('t' + n, { parts: Array.from({ length: 4900 }, () => ({ shape: 'box', size: [1, 1, 1], surface: 'red' })) })) }") // prettier-ignore
    const { build } = await rebuild(blank(), 'a', { code })
    expect(build.things).toHaveLength(4)
  })

  test('nothing is left: that is said', async () => {
    const code = program(
      SWITCH,
      `return { things: [thing('x', { type: 'chair' }), set.on && thing('y', { type: 'chair' })] }`,
    )
    const hand = edit(await make(code), { op: 'remove', id: 'a.x' })
    await expect(rebuild(hand, 'a', { options: { on: false } })).rejects.toThrow('nothing of "a" would be left')
    const { house } = await rebuild(hand, 'a', { options: { on: false }, fresh: true })
    expect(house.objects.map(({ id }) => id)).toEqual(['a.x'])
  })

  test('a thing that is of another type for a while keeps its changes', async () => {
    const code = program(
      SWITCH,
      `return { things: [thing('stall', set.on ? { parts: ${box()} } : { type: 'bench' })] }`,
    )
    const start = await make(code)
    const parts = one(start, 'a.stall').parts!.map((part) => ({ ...part, surface: 'red' }))
    const hand = edit(start, { op: 'set', id: 'a.stall', item: { parts, position: [3, 0] } })
    const bench = await rebuild(hand, 'a', { options: { on: false } })
    expect(one(bench.house, 'a.stall')).toMatchObject({ type: 'bench', position: [3, 0] })
    expect(bench.waiting).toEqual(['stall.body'])
    const back = await rebuild(bench.house, 'a', { options: { on: true } })
    expect(one(back.house, 'a.stall')).toEqual(one(hand, 'a.stall'))
  })

  test('a change that can not be done now waits', async () => {
    const code = program(
      SWITCH,
      `return { things: [thing('x', set.on ? { parts: ${box()} } : { type: 'chair', lift: 1 })] }`,
    )
    const hand = edit(await make(code), { op: 'add', to: 'objects', item: { type: 'table', id: 'desk', position: [0, 0] } }, { op: 'set', id: 'a.x', item: { stands: 'desk' } }) // prettier-ignore
    const off = await rebuild(hand, 'a', { options: { on: false } })
    expect(off.problems).toEqual([expect.stringMatching(/a\.x can't be done now and waits: .*lift or stands/)])
    expect(one((await rebuild(off.house, 'a', { options: { on: true } })).house, 'a.x').stands).toBe('desk')
  })

  test('what is plugged in in a room that furnishes itself stays so', async () => {
    const start = blank()
    start.floors[0]!.rooms[0] = { ...start.floors[0]!.rooms[0]!, from: 'living' }
    const code = program('{}', "return { things: [thing('lamp', { type: 'floorlamp' })] }")
    const made = await make(code, start)
    const hand = { ...made, objects: made.objects.map((thing) => ({ ...thing, name: 'Lamp', outlet: `${start.floors[0]!.rooms[0]!.id}.socket` })) } // prettier-ignore
    expect(validateHouse(hand)).toEqual([])
    const { house, problems } = await rebuild(hand, 'a', { seed: 2 })
    expect([house.objects, problems]).toEqual([hand.objects, []])
  })

  test('stairs that turn the other way are not turned', async () => {
    const made = await make(program('{}', "return { things: [thing('way', { type: 'cornerstairs' })] }"))
    const hand = edit(made, { op: 'set', id: 'a.way', item: { turn: -90 } })
    expect(one((await rebuild(hand, 'a', { seed: 2 })).house, 'a.way')).toEqual(one(hand, 'a.way'))
  })

  test('what somebody has put on another floor keeps its build when the first floor goes', async () => {
    const start = edit(blank(), { op: 'add', to: 'floors', item: { id: 'attic', name: 'Attic', height: 2.4 } })
    const code = program('{}', "return { things: [thing('x', { type: 'chair' }), thing('y', { type: 'chair', at: [1, 0] })] }") // prettier-ignore
    const { house } = await rebuild(start, 'a', { code, floor: 'attic' })
    const ground = start.floors[0]!.id
    const left = edit(house, { op: 'set', id: 'a.x', item: { floor: ground } }, { op: 'remove', id: 'attic' })
    expect(left.builds).toMatchObject([{ id: 'a', floor: ground }])
    expect((await rebuild(left, 'a', { seed: 2 })).house.objects.map(({ id }) => id)).toEqual(['a.x'])
  })

  test('a new thing is not called like a build', async () => {
    const { house } = await rebuild(blank(), 'bench', { code: STADIUM })
    const next = edit(house, { op: 'add', to: 'objects', item: { type: 'bench', position: [70, 0] } })
    expect(next.objects.at(-1)!.id).toBe('bench-2')
  })

  test('prop replacement, cleared prop changes, replaced parts, id clash and code+like', async () => {
    const two = program(
      SWITCH,
      `return { things: [thing('s1', { parts: ${box()} }), set.on && thing('s2', { at: [3, 0], parts: ${box()} })] }`,
    )
    const start = await make(two)
    // 1. Inline thing replaced with a `from` prop keeps its prop changes across rebuild.
    const asProp = edit(start, {
      op: 'set',
      id: 'a.s1',
      changes: { parts: null, from: 'stall', changes: { canopy: { surface: '#b3261e' } } },
    })
    const rebuilt = await rebuild(asProp, 'a', { options: { on: false } })
    expect(one(rebuilt.house, 'a.s1')).toMatchObject({ from: 'stall', changes: { canopy: { surface: '#b3261e' } } })
    expect(rebuilt.waiting).toEqual([])

    // 2. Clearing `changes` on a `from` thing stays cleared across rebuild.
    const propCode = program(
      SWITCH,
      `return { things: [thing('c1', { from: 'chair', changes: { seat: { surface: '#aa2222' } } }), set.on && thing('c2', { from: 'chair', at: [2, 0] })] }`,
    )
    const pStart = await make(propCode)
    const cleared = edit(pStart, { op: 'set', id: 'a.c1', changes: { changes: null } })
    expect(one((await rebuild(cleared, 'a', { options: { on: false } })).house, 'a.c1').changes).toBeUndefined()

    // 3. Waiting part changes are dropped when parts are replaced altogether by hand.
    const partCode = program(
      SWITCH,
      `return { things: [thing('s1', { parts: [${box().slice(1, -1)}, ...(set.on ? [{ name: 'top', shape: 'box', size: [1, 1, 0.1], at: [0, 0, 1], surface: '#ffffff' }] : [])] })] }`,
    )
    const painted = structuredClone(await make(partCode))
    one(painted, 'a.s1').parts!.find((p) => p.name === 'top')!.surface = '#b3261e'
    const off = await rebuild(painted, 'a', { options: { on: false } })
    expect(off.waiting).toEqual(['s1.top'])
    const replaced = edit(off.house, {
      op: 'set',
      id: 'a.s1',
      changes: { parts: [{ name: 'custom', shape: 'box', size: [1, 1, 1], at: [0, 0, 0], surface: '#333333' }] },
    })
    const back = await rebuild(replaced, 'a', { options: { on: true } })
    expect(back.waiting).toEqual([])
    expect(back.problems).toEqual([])

    // 4. Growing into an id already in the house fails with a clear BuildError.
    const oneOnly = (await rebuild(start, 'a', { options: { on: false } })).house
    const clash = edit(oneOnly, { op: 'add', to: 'objects', item: { id: 'a.s2', type: 'chair', position: [8, 8] } })
    await expect(rebuild(clash, 'a', { options: { on: true } })).rejects.toThrow('already in the house')

    // 5. Passing both code and like says so directly.
    await expect(rebuild(start, 'b', { code: two, like: 'a' })).rejects.toThrow('either code or like')
  })
})

test('cables go along with the sockets of a build, each with its own', async () => {
  const code = `export default function () {
    return { things: [0, 1].map((i) => thing('jack-' + i, { type: 'socket', at: [i, 0] })) }
  }`
  const floor = blank().floors[0]!.id
  const { house } = await rebuild(blank(), 'kit', { code, position: [2, 7.83], floor })
  const ends = (one: House) => one.objects.map((socket) => anchorOf(one, socket))
  const down = ([x, y, z]: P3): P3[] => [[x, y, 2], [x, y, z]] // prettier-ignore
  house.lines = ends(house).map((end, i) => ({ id: `wire-${i}`, floor, type: 'power', state: 'planned', path: down(end) })) // prettier-ignore
  // By as much as they are apart: one comes to where the other was.
  for (const x of [3, 1, 6]) {
    const { house: next, changed } = await rebuild(house, 'kit', { position: [x, 7.83] })
    expect(next.lines!.map(({ path }) => path.at(-1))).toEqual(ends(next))
    expect(changed).toEqual(expect.arrayContaining(['wire-0', 'wire-1']))
    expect(validateHouse(next)).toEqual([])
  }
})

test('two outlets that change places keep a cable each, and the one between them stays', async () => {
  const code =
    "export default () => ({ things: [-1, 1].map((x, i) => thing('s' + i, { type: 'lampoutlet', at: [x, 0] })) })"
  const floor = blank().floors[0]!.id
  const { house } = await rebuild(blank(), 'kit', { code, position: [5, 4], floor })
  const [a, b] = house.objects.map((one) => anchorOf(house, one)) as [P3, P3]
  const line = (id: string, path: P3[]) => ({ id, floor, type: 'power' as const, state: 'planned' as const, path })
  house.lines = [line('a', [[a[0], 2, a[2]], a]), line('b', [[b[0], 2, b[2]], b]), line('both', [a, b])] // prettier-ignore
  const { house: next } = await rebuild(house, 'kit', { rotation: 180 })
  const [first, second] = next.objects.map((one) => anchorOf(next, one))
  expect([first, second]).toEqual([b, a])
  expect(next.lines!.map(({ path }) => path.at(-1))).toEqual([first, second, b])
})

test('a piece from a file that is made of parts by hand stays so', async () => {
  const code = "export default () => ({ things: [thing('c', { from: 'chair', changes: { pad: 'none' } })] })"
  const { house } = await rebuild(blank(), 'kit', { code, position: [5, 4], floor: blank().floors[0]!.id })
  const parts = [{ name: 'box', shape: 'box', size: [0.5, 0.5, 0.5], surface: 'wood' }]
  const byHand = edit(house, { op: 'set', id: 'kit.c', item: { parts, from: null, changes: null } })
  const { house: next, waiting } = await rebuild(byHand, 'kit', { rotation: 90 })
  expect(waiting).toEqual([])
  expect(next.objects[0]).toMatchObject({ parts })
})

test('a change its program made to a piece stays away once it is taken away by hand', async () => {
  const code = `export const options = { spare: { type: 'boolean', default: false } }
export default (options) => {
  const chair = thing('c', { from: 'chair', changes: { pad: 'none', seat: { surface: 'blue' } } })
  const bench = thing('d', { type: 'bench', at: [2, 0] })
  return { things: options.spare ? [bench] : [chair, bench] }
}`
  const { house } = await rebuild(blank(), 'kit', { code, position: [5, 4], floor: blank().floors[0]!.id })
  const changes = (one: House) => one.objects.find(({ id }) => id === 'kit.c')?.changes
  const seat = { seat: { surface: 'blue' } }
  const byHand = edit(house, { op: 'set', id: 'kit.c', item: { changes: seat } })
  const turned = (await rebuild(byHand, 'kit', { rotation: 90 })).house
  expect(changes(turned)).toEqual(seat)
  // It waits while the chair isn't there, also in the file.
  const without = (await rebuild(turned, 'kit', { options: { spare: true } })).house
  expect(without.builds![0]!.changes).toEqual({ c: { changes: { pad: null } } })
  expect(validateHouse(without)).toEqual([])
  expect(changes((await rebuild(without, 'kit', { options: { spare: false } })).house)).toEqual(seat)
  // Another change by hand after that.
  const back = { back: { surface: 'red' } }
  const more = edit(turned, { op: 'set', id: 'kit.c', item: { changes: back } })
  expect(changes((await rebuild(more, 'kit', { rotation: 0 })).house)).toEqual(back)
})

test('of what is in a piece on a piece only what is different counts as changed by hand', () => {
  const book = { seed: 2, changes: { cover: 'none' as const } }
  expect(changesOver({ book, pad: 'none' }, { book: { seed: 2 }, pad: 'none' })).toEqual({ book: { seed: 2, changes: { cover: null } } }) // prettier-ignore
  expect(changesOver({ book }, { book: { from: 'box.prop.ts' } })).toEqual({ book: { from: 'box.prop.ts' } })
  expect(changesOver({ book }, { book, pad: 'none' })).toEqual({ pad: 'none' })
})

test('what the function changes about a thing after thing() counts, and changes by hand stay over it', async () => {
  const code = `export const options = { width: { type: 'number', minimum: 1, maximum: 6, default: 2 } }
  export default ({ width }) => {
    const t = thing('board', { parts: [{ name: 'top', shape: 'box', size: [1, 1, 0.1], surface: 'wood' }] })
    t.parts[0].size[0] = width
    t.position = [width, 1]
    return { things: [t, { ...thing('post', { type: 'bench' }), position: [0, width] }] }
  }`
  const { house } = await rebuild(blank(), 'kit', { code })
  const [board, post] = house.objects
  expect(board).toMatchObject({ position: [2, 1], parts: [{ size: [2, 1, 0.1] }] })
  expect(post!.position).toEqual([0, 2])

  const wide = await rebuild(house, 'kit', { options: { width: 4 } })
  expect(wide.house.objects[0]).toMatchObject({ position: [4, 1], parts: [{ size: [4, 1, 0.1] }] })
  expect(wide.house.objects[1]!.position).toEqual([0, 4])
  expect(wide.waiting).toEqual([])

  const painted: House = {
    ...house,
    objects: [{ ...board!, position: [2, 3], parts: [{ ...board!.parts![0]!, surface: '#cc2222' }] }, post!],
  }
  const again = await rebuild(painted, 'kit', { options: { width: 4 } })
  expect(again.house.objects[0]).toMatchObject({
    position: [4, 3],
    parts: [{ size: [4, 1, 0.1], surface: '#cc2222' }],
  })
})

test('a thing its function has broken after thing() is told with its line', async () => {
  const broken = (change: string) => `export default () => {
    const t = thing('box', { parts: [{ shape: 'box', size: [1, 1, 1], surface: 'wood' }] })
    ${change}
    return { things: [t] }
  }`
  for (const [change, message] of [
    ['t.position = null', 'position must be [x, y]'],
    ['delete t.rotation', 'rotation must be a number'],
    ["t.parts = 'bad'", 'parts must be'],
    ['t.parts[0].size = [1, 1]', 'size must be'],
    ['t.colour = "red"', 'unknown field "colour"'],
  ] as const) {
    const made = rebuild(blank(), 'kit', { code: broken(change) })
    await expect(made).rejects.toThrow(BuildError)
    await expect(made).rejects.toThrow('the program, line 2: thing "box", as it was changed after thing(…)')
    await expect(made).rejects.toThrow(message)
  }
  // What names something of the house is right or wrong only there.
  const inside = await rebuild(blank(), 'kit', { code: broken(`t.floor = '${blank().floors[0]!.id}'`) })
  expect(inside.house.objects[0]!.floor).toBe(blank().floors[0]!.id)
  await expect(rebuild(blank(), 'kit', { code: broken("t.floor = 'attic'") })).rejects.toThrow('floor must be one of')
})

test('what a build gives back is counted as it is given back', async () => {
  const long = (after: string) => `export default () => ({
    things: Array.from({ length: 110 }, (_, i) => {
      const t = thing('b' + i, { type: 'bench', name: 'x'.repeat(50000) })
      ${after}
      return t
    }),
  })`
  await expect(rebuild(blank(), 'kit', { code: long('') })).rejects.toThrow('it gives back more than 5000 kB')
  const { house } = await rebuild(blank(), 'kit', { code: long('delete t.name') })
  expect(house.objects).toHaveLength(110)
  expect(house.objects.every((one) => one.name === undefined)).toBe(true)
})

test('a build refuses things under other names, and lists too deep', async () => {
  const badId = `export default () => {
    const t = thing('box', { type: 'bench' })
    t.id = 'forged'
    return { things: [t] }
  }`
  await expect(rebuild(blank(), 'kit', { code: badId })).rejects.toThrow(BuildError)

  const deep = `export default () => {
    let a = [thing('box', { type: 'bench' })]
    for (let i = 0; i < 20; i++) a = [a]
    return { things: a }
  }`
  await expect(rebuild(blank(), 'kit', { code: deep })).rejects.toThrow(BuildError)
})
