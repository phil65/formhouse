import { expect, test } from 'bun:test'
import example from './house.json'
import { guides } from '../src/agent/guides'
import { blankHouse } from '../src/house/blank'
import { EditError, applyOps, slug } from '../src/house/edit'
import { testHouse } from './house'
import { find } from '../src/house/find'
import { buried, roomAt } from '../src/house/plan'
import type { House, HouseObject } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'

const house = example as unknown as House
const run = (...ops: unknown[]) => applyOps(house, ops)
const object = (h: House, id: string) => h.objects.find((o) => o.id === id)!
const problems = (ops: unknown): string[] => {
  try {
    applyOps(house, ops)
  } catch (error) {
    if (error instanceof EditError) return error.problems
    throw error
  }
  return []
}

test('set merges, null deletes, the old house stays as it was', () => {
  const before = JSON.stringify(house)
  const result = run(
    { op: 'set', id: 'front-door', surface: '#c00' },
    { op: 'set', id: 'armchair', item: { surface: '#345', name: null } },
    { op: 'set', id: 'scene', snowfall: true, time: 'night' },
    { op: 'set', id: 'house', name: 'Ours' },
  )
  expect(find(result.house, 'front-door', 'opening')!.item.surface).toBe('#c00')
  expect(object(result.house, 'armchair')).not.toHaveProperty('name')
  expect(result.house.scene).toMatchObject({ snowfall: true, time: 'night', season: 'winter' })
  expect(result.house.name).toBe('Ours')
  expect(result.changed).toEqual(['front-door', 'armchair', 'scene', 'house'])
  expect(result.summary[0]).toBe('changed front-door: surface #8c3b2e -> #c00')
  expect(JSON.stringify(house)).toBe(before)
})

test('set with a place', () => {
  const { house: h, warnings } = run({ op: 'set', id: 'sofa', place: { under: 'living-window-west' } })
  expect(object(h, 'sofa')).toMatchObject({ position: [0.65, 4], rotation: 90, floor: 'ground' })
  expect(warnings).toEqual([])
  // An explicit rotation wins; things can go to another floor or outside.
  expect(object(run({ op: 'set', id: 'cat', place: { room: 'child' }, rotation: 45 }).house, 'cat')).toMatchObject({
    floor: 'upper',
    rotation: 45,
  })
  expect(object(run({ op: 'set', id: 'cat', place: { room: 'terrace' } }).house, 'cat')).not.toHaveProperty('floor')
})

test('add makes ids and fills in defaults', () => {
  const { house: h, changed } = run(
    { op: 'add', to: 'objects', item: { type: 'sofa', place: { room: 'study' } } },
    { op: 'add', to: 'objects', item: { type: 'tree', name: 'Omas Apfelbäumchen', position: [-3, 9] } },
    { op: 'add', to: 'g-north', item: { type: 'window' } },
    { op: 'add', to: 'ground', item: { kind: 'wall', from: [0, 5], to: [2, 5] } },
    { op: 'add', to: 'main-roof', item: { type: 'skylight', position: [4, 6] } },
    {
      op: 'add',
      to: 'zones',
      item: {
        id: 'bed',
        outline: [
          [-3, 0],
          [-3, 2],
          [-1, 2],
          [-1, 0],
        ],
        surface: 'soil',
      },
    },
  )
  expect(changed).toEqual(['sofa-2', 'omas-apfelbaumchen', 'window', 'wall', 'skylight', 'bed'])
  expect(find(h, 'window', 'opening')!.item).toMatchObject({ width: 1.2, sill: 0.9, at: 4.3 })
  expect(find(h, 'wall', 'wall')!.item).toMatchObject({ thickness: 0.12, exterior: false, openings: [] })
  expect(find(h, 'skylight', 'roofItem')!.item.size).toEqual([0.8, 1.2])
  expect(find(h, 'bed', 'zone')!.item.outline[0]).toEqual([-1, 0])
})

test('a new opening finds a free spot', () => {
  const { house: h } = run({ op: 'add', to: 'g-south', item: { type: 'window', width: 0.8 } })
  expect(find(h, 'window', 'opening')!.item.at).toBeCloseTo(4.9, 0)
  expect(problems([{ op: 'add', to: 'g-south', item: { type: 'garage', at: 6 } }])[0]).toContain('overlaps')
})

test('remove, and what belongs to it', () => {
  const { house: h, summary } = run(
    { op: 'remove', id: 'upper' },
    { op: 'remove', id: 'chimney' },
    { op: 'remove', id: 'kitchen-window' },
  )
  expect(h.floors).toHaveLength(1)
  expect(h.objects.some((o) => o.floor === 'upper')).toBe(false)
  expect(find(h, 'chimney')).toBeUndefined()
  expect(find(h, 'kitchen-window')).toBeUndefined()
  expect(summary[0]).toContain('objects on it')
})

test('changing the type drops what belonged to the old one', () => {
  const { house: h } = run(
    { op: 'set', id: 'christmas-tree', type: 'plant' },
    { op: 'set', id: 'dining-table', type: 'roundtable', surface: '#fff' },
    { op: 'set', id: 'kitchen-window', type: 'glassdoor' },
  )
  expect(object(h, 'dining-table')).toMatchObject({ type: 'roundtable', surface: '#fff' })
  expect(object(h, 'dining-table')).not.toHaveProperty('size')
  const door = find(h, 'kitchen-window', 'opening')!.item
  expect(door).toMatchObject({ sill: 0, height: 2.2, width: 1.2 })
  expect(door).not.toHaveProperty('shutters')
})

test('all or nothing, with every problem', () => {
  const found = problems([
    { op: 'set', id: 'sofa', surface: '#123' },
    { op: 'set', id: 'soffa', surface: '#123' },
    { op: 'remove', id: 'nowhere-at-all' },
    { op: 'set', id: 'rug', position: 'middle' },
    { op: 'add', to: 'objects', item: { type: 'chair' } },
  ])
  expect(found).toHaveLength(4)
  expect(found[0]).toContain('op 2: No thing "soffa"; did you mean "sofa"')
  expect(found.join()).toContain('say where with `place`')
  expect(found.join()).toContain('object "rug": position must be')
})

test('broken items give messages, not crashes', () => {
  for (const item of [
    { type: 'custom', parts: [{ shape: 'box' }], place: { room: 'living' } },
    { type: 'custom', parts: 'box', place: { room: 'living' } },
    { type: 'sofa', size: 'big', place: { room: 'living' } },
    { type: 'sofa', place: 7 },
    { type: 'spaceship', place: { room: 'living' } },
    {},
    null,
  ]) {
    expect(problems([{ op: 'add', to: 'objects', item }]).length).toBeGreaterThan(0)
  }
  expect(problems([{ op: 'add', to: 'ground', item: { kind: 'room', outline: [1, 2, 3] } }]).length).toBeGreaterThan(0)
  expect(problems([{ op: 'add', to: 'ground', item: { kind: 'wall', from: 1, to: 2 } }]).length).toBeGreaterThan(0)
  expect(problems([{ op: 'add', to: 'g-south', item: { width: 'x' } }]).length).toBeGreaterThan(0)
  for (const ops of ['nonsense', '[{', 5, [], null, undefined, ['x'], [[]]])
    expect(problems(ops).length).toBeGreaterThan(0)
})

test('an op that needs what an earlier one broke', () => {
  const found = problems([
    { op: 'set', id: 'g-west', from: null },
    { op: 'set', id: 'cat', place: { room: 'living', against: 'west' } },
  ])
  expect(found).toEqual([expect.stringContaining('from must be [east, north]')])
})

test('typical slips of models are understood', () => {
  const red = (ops: unknown) => object(applyOps(house, ops).house, 'sofa').surface
  expect(red('[{"op":"set","id":"sofa","surface":"red"}]')).toBe('red')
  expect(red({ ops: '[{"op":"set","id":"sofa","surface":"red"}]' })).toBe('red')
  expect(red({ op: 'update', id: 'sofa', changes: { color: 'red' } })).toBe('red')
  expect(red([{ id: 'sofa', surface: 'red' }])).toBe('red')
  expect(red(['{"id":"SOFA","item":"{\\"surface\\":\\"red\\"}"}'])).toBe('red')
  expect(run({ to: 'kitchen', type: 'plant' }).house.objects.at(-1)).toMatchObject({ id: 'plant', floor: 'ground' })
  expect(run({ op: 'add', type: 'plant', room: 'bath' }).house.objects.at(-1)).toMatchObject({ floor: 'upper' })
  expect(object(run({ op: 'move', id: 'cat', room: 'kitchen' }).house, 'cat').position[0]).toBeGreaterThan(7)
  // The person's own words for a thing.
  expect(run({ op: 'set', id: "Grandma's armchair", surface: 'red' }).changed).toEqual(['armchair'])
  expect(
    object(run({ op: 'add', to: 'kitchen', item: { id: 'p', type: 'plant', position: [9, 3] } }).house, 'p').floor,
  ).toBe('ground')
})

test('what set and add refuse', () => {
  expect(problems([{ op: 'set', id: 'house', objects: [] }])[0]).toContain("can't be set")
  expect(problems([{ op: 'set', id: 'ground', walls: [] }])[0]).toContain("can't be set")
  expect(problems([{ op: 'set', id: 'living', place: { room: 'hall' } }])[0]).toContain('only objects')
  expect(problems([{ op: 'add', to: 'objects', item: { id: 'sofa', type: 'sofa', position: [1, 1] } }])[0]).toContain(
    'is taken',
  )
  expect(problems([{ op: 'add', to: 'nirgends', item: { outline: [] } }])[0]).toContain('to must be')
  expect(problems([{ op: 'remove', id: 'scene' }])[0]).toContain("can't be removed")
  expect(run({ op: 'set', id: 'living', walls: 'brick' }).changed).toEqual(['living'])
})

test('warnings also for what a moved door does to other things', () => {
  expect(run({ op: 'set', id: 'garage-side-door', at: 3.9 }).warnings.join()).toContain('fridge blocks')
  expect(run({ op: 'set', id: 'garage-side-door', surface: 'red' }).warnings).toEqual([])
  expect(run({ op: 'set', id: 'sofa', position: [3, 3.9] }).warnings.join()).toContain('coffee-table')
})

test('slugs', () => {
  expect(slug("Großmutter's Küchentisch!")).toBe('grossmutters-kuchentisch')
  expect(slug('日本')).toBe('')
})

test('an added object turns its back to the wall it is placed against', () => {
  const facing = { north: 0, east: 270, south: 180, west: 90 }
  for (const [against, rotation] of Object.entries(facing)) {
    const item = { id: 'new', type: 'dresser', place: { room: 'craft', against } }
    expect(object(run({ op: 'add', to: 'objects', item }).house, 'new').rotation).toBe(rotation)
  }
})

test('a place is resolved while another op of the same edit still has to put something right', () => {
  const wide = structuredClone(house)
  const second = { id: 'second', type: 'window', at: 4.2, width: 0.8, height: 1.2, sill: 0.9, panes: 1 } as const
  wide.floors[0]!.walls[0]!.openings.push(second)
  const item = { id: 'new', type: 'dresser', place: { under: 'living-window-south' } }
  const { house: result } = applyOps(wide, [
    { op: 'set', id: 'living-window-south', item: { width: 2.8 } },
    { op: 'add', to: 'objects', item },
    { op: 'remove', id: 'second' },
  ])
  expect(object(result, 'new').position[0]).toBeCloseTo(2.5, 1)
})

test('a point beside a wall is the spot at the wall next to it, and what is no point is told', () => {
  const place = { room: 'living', against: 'west' }
  const sofa = (item: object) => [{ op: 'add', to: 'objects', item: { id: 'new', type: 'sofa', ...item } }]
  const [x, y] = object(applyOps({ ...house, objects: [] }, sofa({ place, position: [3, 2.4] })).house, 'new').position
  expect(x).toBeLessThan(1)
  expect(y).toBe(2.4)
  for (const position of [[2], ['2 m', 1], [2, null]])
    expect(problems(sofa({ place, position })).join()).toStartWith('object "new": position must be [east, north]')
  expect(problems(sofa({ place: { ...place, facing: [Number.NaN, 1] } })).join()).toContain('place.facing must be')
})

test('the photo materials are safe from the agent', () => {
  const materials = { x: { image: 'https://example.com/x.png', size: [1, 1] } }
  expect(problems([{ op: 'set', id: 'house', item: { materials } }])).toHaveLength(1)
})

test('with a cellar, things outside go to the ground floor', () => {
  const deep = structuredClone(house)
  deep.floors.unshift({
    ...structuredClone(deep.floors[1]!),
    id: 'cellar',
    name: 'Cellar',
    height: 2.1,
    elevation: -2.3,
  })
  deep.floors[0]!.walls = deep.floors[0]!.walls.map((w) => ({ ...w, id: `c-${w.id}`, openings: [] }))
  deep.floors[0]!.rooms = deep.floors[0]!.rooms.map((r) => ({ ...r, id: `c-${r.id}` }))
  deep.floors[1]!.elevation = 0.15
  const item = { id: 'new', type: 'wreath', place: { outside: 'south' } }
  expect(object(applyOps(deep, [{ op: 'add', to: 'objects', item }]).house, 'new').lift).toBeGreaterThan(1)
  // Looking at the cellar one sees nothing of the garden: it would hang in the air over it.
  expect(['cellar', deep.floors[1]!.id, 'outside'].map((view) => buried(deep, view))).toEqual([true, false, false])
})

test('an opening never becomes a window by mistake', () => {
  const house = testHouse('de')
  const wall = house.floors[0]!.walls.find((w) => !w.exterior && !w.openings.length)!
  const add = (item: object, to = wall.id) => applyOps(house, [{ op: 'add', to, item }])
  const made = (result: ReturnType<typeof add>) => find(result.house, result.changed[0]!)!.item
  expect(made(add({ kind: 'door', at: 1 }))).toMatchObject({ type: 'door', sill: 0, height: 2.05 })
  expect(made(add({ kind: 'opening', type: 'passage', at: 1 }))).toMatchObject({ type: 'passage' })
  expect(() => add({ at: 1, width: 0.9 })).toThrow('an opening needs a type: window, door')
  expect(() => add({ kind: 'door', type: 'window', at: 1 })).toThrow("don't go together")
  expect(() => add({ kind: 'dor', at: 1 })).toThrow('type')
  // The same mistake with a roof, a skylight and furniture.
  expect(made(add({ kind: 'hip', rect: [20, 0, 24, 4], eaves: 3 }, 'roofs'))).toMatchObject({ type: 'hip' })
  const roof = house.roofs[0]!.id
  expect(made(add({ kind: 'skylight', at: [3, 2] }, roof))).toMatchObject({ type: 'skylight', position: [3, 2] })
  expect(made(add({ kind: 'sofa', at: [2, 2] }, 'ground'))).toMatchObject({ type: 'sofa', position: [2, 2] })
  // A window down to the floor raises the question; one with a sill doesn't.
  const doubts = (item: object) =>
    add({ type: 'window', at: 1, ...item }).warnings.filter((w) => w.includes('is a door meant'))
  expect(doubts({ width: 0.9, height: 2, sill: 0 })).toHaveLength(1)
  expect(doubts({ width: 0.9, height: 1.2, sill: 0.9 })).toHaveLength(0)
})

test('the example of the guide to floor plans works', () => {
  const [, code] = /edit\(\[\n([\s\S]*?)\n\]\)/.exec(guides().floorPlan)!
  const empty = blankHouse('Test', { floor: 'EG', room: 'Zimmer' })
  const ground = empty.floors[0]!
  const house = { ...empty, roofs: [], objects: [], floors: [{ ...ground, id: 'ground', walls: [], rooms: [] }] }
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- our own text
  const ops = new Function(`return [${code}]`)() as unknown[]
  const { house: next } = applyOps(house, ops)
  expect(next.floors[0]!.walls[0]!.openings.map((o) => o.type)).toEqual(['door', 'window'])
  expect(next.roofs[0]).toMatchObject({ type: 'hip', items: [{ type: 'skylight' }] })
  expect(next.objects.map((o) => o.type)).toEqual(['windingstairs'])
})

test('new openings stay clear of inner wall ends, and explicit hits warn', () => {
  for (const [wall, item, wallAt] of [
    ['g-north', { type: 'window' }, 5],
    ['g-south', { type: 'door' }, 5],
    ['u-south', { type: 'window' }, 5],
    ['u-east', { type: 'window' }, 4],
  ] as const) {
    const r = run({ op: 'add', to: wall, item: { id: 'new', ...item } })
    const o = find(r.house, 'new', 'opening')!.item
    expect(o.at - o.width / 2 >= wallAt + 0.05 || o.at + o.width / 2 <= wallAt - 0.05).toBe(true)
    expect(r.warnings.filter((w) => w.includes('meets the wall'))).toEqual([])
  }
  const explicit = run({ op: 'add', to: 'g-south', item: { id: 'new', type: 'door', at: 5 } })
  expect(explicit.warnings.join()).toContain('meets the wall')
})

test('changing an opening to or from garage adjusts its width and drops unused fields', () => {
  const toGarage = run({ op: 'set', id: 'front-door', type: 'garage' })
  const fg = find(toGarage.house, 'front-door', 'opening')!.item
  expect(fg).toMatchObject({ type: 'garage', width: 2.5, height: 2.15, sill: 0 })
  expect(fg).not.toHaveProperty('hinge')

  const winToGarage = run({ op: 'set', id: 'kitchen-window', type: 'garage' })
  const wg = find(winToGarage.house, 'kitchen-window', 'opening')!.item
  expect(wg).toMatchObject({ type: 'garage', width: 2.5, height: 2.15, sill: 0 })
  expect(wg).not.toHaveProperty('panes')
  expect(wg).not.toHaveProperty('shutters')

  const fromGarage = run({ op: 'set', id: 'garage-door', type: 'door' })
  expect(find(fromGarage.house, 'garage-door', 'opening')!.item).toMatchObject({
    type: 'door',
    width: 0.9,
    height: 2.05,
    sill: 0,
  })

  // When a wall has no room for a 2.5 m garage door, keep the width and warn.
  const tight = applyOps(blankHouse('Test', { floor: 'Ground', room: 'Room' }), [
    { op: 'add', to: 'ground', item: { kind: 'wall', id: 'short', from: [0, 4], to: [1.8, 4] } },
    { op: 'add', to: 'short', item: { id: 'd', type: 'door', at: 0.9 } },
  ]).house
  const narrow = applyOps(tight, [{ op: 'set', id: 'd', type: 'garage' }])
  expect(find(narrow.house, 'd', 'opening')!.item.width).toBe(0.9)
  expect(narrow.warnings.join()).toContain('garage')
})

test('room outlines with repeated or closing points keep all walls for placing', () => {
  const corners = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  for (const outline of [
    [...corners, corners[0]],
    [corners[0], corners[1], ...corners.slice(1)],
  ]) {
    const r = applyOps(blankHouse('Test', { floor: 'Ground', room: 'Room' }), [{ op: 'set', id: 'room-1', outline }])
    expect(r.house.floors[0]!.rooms[0]!.outline).toHaveLength(4)
    for (const place of [
      { room: 'room-1', against: 'south' },
      { room: 'room-1', against: 'west' },
      { room: 'room-1', under: 'window-1' },
    ]) {
      expect(() => applyOps(r.house, [{ op: 'add', to: 'objects', item: { type: 'sofa', place } }])).not.toThrow()
    }
  }
})

test('flat things that lie in each other hold nobody up forever', () => {
  const flat = { type: 'rug', floor: 'room', position: [2, 2], rotation: 0, lift: 0.5 }
  const base = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const objects = [
    { ...flat, id: 'a', floor: 'ground' },
    { ...flat, id: 'b', floor: 'ground' },
    { ...flat, id: 'c', type: 'candles', floor: 'ground', lift: 0.515 },
  ] as HouseObject[]
  const stack: House = { ...base, objects }
  expect(validateHouse(stack)).toEqual([])
  const both = applyOps(stack, [
    { op: 'remove', id: 'a' },
    { op: 'remove', id: 'b' },
  ])
  expect(object(both.house, 'c').lift).toBeUndefined()
  // Nothing is left under it: it doesn't stand on itself.
  expect(object(applyOps(stack, [{ op: 'remove', id: 'b' }]).house, 'a').lift).toBeUndefined()
})

test('what is handed in stays as it was, and the house has its own copy', () => {
  const wall = { id: 'w1', from: [0, 0], to: [5, 0], thickness: 0.3, exterior: true, openings: [] }
  const floor = { id: 'attic', name: 'Attic', walls: [wall], rooms: [] }
  const ops = [
    { op: 'add', to: 'floors', item: floor },
    { op: 'set', id: 'w1', item: { thickness: 0.2 } },
    { op: 'add', to: 'attic', item: { kind: 'wall', id: 'w2', from: [5, 0], to: [5, 5] } },
  ]
  const before = JSON.stringify(ops)
  expect(problems([...ops, { op: 'remove', id: 'nobody' }])).toHaveLength(1)
  expect(JSON.stringify(ops)).toBe(before)
  const { house: next } = run(...ops)
  expect(JSON.stringify(ops)).toBe(before)
  expect(find(next, 'w1', 'wall')!.item.thickness).toBe(0.2)

  const parts = [{ shape: 'box', size: [1, 1, 1], at: [0, 0, 0], surface: 'red' }]
  const item = { id: 'cube', type: 'custom', parts, place: { room: 'living' } }
  const made = run({ op: 'add', to: 'objects', item }).house
  parts[0]!.surface = 'blue'
  expect(object(made, 'cube').parts![0]!.surface).toBe('red')
})

test('only words for an op are one', () => {
  for (const op of ['constructor', 'toString', '__proto__'])
    expect(problems([{ op, id: 'sofa' }])[0]).toContain('op must be "set", "add" or "remove"')
})

test('a place in words within the room or terrace something is added to', () => {
  const sofa = run({ op: 'add', to: 'study', item: { id: 'new', type: 'armchair', place: { against: 'north' } } })
  expect(roomAt(house.floors[0]!, object(sofa.house, 'new').position)?.id).toBe('study')
  const bench = run({ op: 'add', to: 'terrace', item: { id: 'new', type: 'bench', place: { center: true } } })
  expect(object(bench.house, 'new').floor).toBeUndefined()
  // "on" says that it shines, not where it is.
  for (const on of [true, false]) {
    const lamp = run({
      op: 'add',
      to: 'study',
      item: { id: 'new', type: 'floorlamp', on, place: { against: 'north' } },
    })
    expect(roomAt(house.floors[0]!, object(lamp.house, 'new').position)?.id).toBe('study')
    expect(object(lamp.house, 'new').on).toBe(on)
  }
  // Another room in the place wins, as before.
  const other = run({ op: 'add', to: 'study', item: { id: 'new', type: 'armchair', place: { room: 'living' } } })
  expect(roomAt(house.floors[0]!, object(other.house, 'new').position)?.id).toBe('living')
})

test('a broken pattern is refused, whatever is wrong with it', () => {
  const image = 'data:image/svg+xml;charset=utf-8,%E0%A4%A'
  const item = { type: 'rug', surface: 'pat', patterns: { pat: { image, size: [1, 1] } }, place: { room: 'living' } }
  expect(() => run({ op: 'add', to: 'objects', item })).not.toThrow(URIError)
})

test('roofs steep at the eaves: what they get by themselves, and what does not go with them', () => {
  const type = (roof: object) =>
    run({ op: 'set', id: 'main-roof', ...roof }).house.roofs.find((r) => r.id === 'main-roof')!
  expect(type({ type: 'mansard' })).toMatchObject({ type: 'mansard', pitch: 25 })
  expect(type({ type: 'mansard' })).not.toHaveProperty('ridge')
  expect(type({ type: 'barrel', pitch: 50, ridge: 'x' })).toMatchObject({ pitch: 50, ridge: 'x' })
  const kinked = run({ op: 'set', id: 'main-roof', type: 'gambrel', steep: 65, kink: 1.5 }).house
  const back = applyOps(kinked, [{ op: 'set', id: 'main-roof', type: 'hip', pitch: 40 }]).house
  expect(back.roofs.find((r) => r.id === 'main-roof')).not.toHaveProperty('steep')
  expect(problems([{ op: 'set', id: 'main-roof', steep: 60 }]).join()).toContain('mansard or gambrel')
  expect(problems([{ op: 'set', id: 'main-roof', type: 'mansard', kink: 15 }]).join()).toMatch(
    /kink is at most [\d.]+, got 15/,
  )
  expect(problems([{ op: 'set', id: 'main-roof', type: 'gambrel', steep: 50, pitch: 60 }]).join()).toContain(
    'less than the 50',
  )
})

test('a barrel roof that is as good as flat is refused', () => {
  const barrel = { op: 'set', id: 'main-roof', type: 'barrel' }
  expect(problems([{ ...barrel, pitch: 3 }]).join()).toContain('from 5 degrees at the eaves on (60 is usual), got 3')
  expect(problems([{ ...barrel, pitch: 5 }])).toEqual([])
})

test('a window with an arch becomes a garage door without it', () => {
  const arched = run({ op: 'set', id: 'kitchen-window', arch: 0.3 }).house
  const { item } = find(applyOps(arched, [{ op: 'set', id: 'kitchen-window', type: 'garage', sill: 0 }]).house, 'kitchen-window', 'opening')! // prettier-ignore
  expect(item).not.toHaveProperty('arch')
})

test('what is wired to something gets the place it asks for, also when that comes later', () => {
  const socket = { op: 'add', to: 'objects', item: { id: 's1', type: 'socket', room: 'living', against: 'south' } }
  const fuse = { op: 'add', to: 'circuits', item: { id: 'f1', name: 'Living room' } }
  const lamp = (more: object, place: object = { room: 'living', against: 'north' }) => ({
    op: 'add',
    to: 'objects',
    item: { id: 'lamp', type: 'floorlamp', place, ...more },
  })
  const placed = ({ house: after }: { house: House }) => {
    const { floor, position, rotation } = object(after, 'lamp')
    return { floor, position, rotation }
  }
  const free = placed(run(socket, lamp({})))
  expect(free.floor).toBe('ground')
  expect(placed(run(socket, lamp({ outlet: 's1' })))).toEqual(free)
  expect(placed(run(lamp({ outlet: 's1' }), socket))).toEqual(free)
  expect(placed(run(socket, fuse, lamp({ circuit: 'f1' })))).toEqual(free)
  expect(placed(run(lamp({ circuit: 'f1' }), socket, fuse))).toEqual(free)
  const move = { op: 'set', id: 'lamp', place: { room: 'living', against: 'north' } }
  expect(placed(run(socket, lamp({ outlet: 's1' }, { room: 'kitchen' }), move))).toEqual(free)
  // What is nowhere is told, and so is what can't have a size.
  expect(problems([lamp({ outlet: 'nope' })])).toEqual([expect.stringContaining('outlet must be the id of a socket')])
  expect(problems([lamp({ circuit: 'nope' })])).toEqual([
    expect.stringContaining('circuit must be the id of a circuit'),
  ])
  expect(problems([socket, lamp({ outlet: 's1', size: [-1, 1, 1] })])).toEqual([
    expect.stringContaining('size must be'),
  ])
})

test('what goes onto a floor that a later op adds is told to come after it', () => {
  const outline = [[0, 0], [4, 0], [4, 4], [0, 4]] // prettier-ignore
  const floor = { op: 'add', to: 'floors', item: { id: 'attic', height: 2.4 } }
  const room = { op: 'add', to: 'attic', item: { kind: 'room', id: 'loft', outline } }
  const chair = { op: 'add', to: 'objects', item: { id: 'c', type: 'chair', floor: 'attic', place: { room: 'loft' } } }
  const [first, ...rest] = problems([chair, floor, room])
  expect(rest).toEqual([])
  expect(first).toMatch(/^op 1: c: No floor "attic"; .*a new one is added before what is on it$/)
  expect(object(run(floor, room, chair).house, 'c')).toMatchObject({ floor: 'attic' })
})

test('a new thing under the id of one that stood on a table stays where it is put when the table moves', () => {
  const home = blankHouse('Home', { floor: 'Ground', room: 'Room' })
  const thing = (id: string, type: string, x: number, y: number) => ({ id, type, position: [x, y], rotation: 0, floor: 'ground' }) // prettier-ignore
  home.objects = [thing('desk', 'table', 2, 3), { ...thing('pot', 'plant', 2, 3), stands: 'desk' }] as HouseObject[]
  const { house: next } = applyOps(home, [
    { op: 'remove', id: 'pot' },
    { op: 'add', to: 'objects', item: thing('pot', 'chair', 8, 5) },
    { op: 'set', id: 'desk', item: { position: [4, 3] } },
  ])
  expect(object(next, 'desk').position).toEqual([4, 3])
  expect(object(next, 'pot')).toEqual(thing('pot', 'chair', 8, 5) as HouseObject)
})

test('the cable of a removed thing does not go along with a new one under its id', () => {
  const home = blankHouse('Home', { floor: 'Ground', room: 'Room' })
  const tv = (x: number, y: number) => ({ id: 'tv', type: 'tv', position: [x, y], rotation: 0, floor: 'ground' })
  home.objects = [
    { id: 'desk', type: 'table', position: [2, 3], rotation: 0, floor: 'ground' },
    { ...tv(2, 3), stands: 'desk' },
  ] as HouseObject[]
  const path = [[2, 2, 0.75], [2, 3, 0.75]] // prettier-ignore
  home.lines = [{ id: 'old', floor: 'ground', type: 'power', state: 'planned', path }] as House['lines'] & object
  const { house: next } = applyOps(home, [
    { op: 'remove', id: 'tv' },
    { op: 'add', to: 'objects', item: tv(8, 5) },
    { op: 'set', id: 'tv', item: { position: [7, 5] } },
  ])
  expect(next.lines![0]!.path).toEqual(path as never)
})

test('parts are kept to a tenth of a millimetre', () => {
  const given = {
    shape: 'box',
    size: [0.1 + 0.2, 1 / 3, 1],
    at: [Math.sin(1), -1e-17, 0],
    rotate: [0, 0, 100 / 7],
    surface: 'wood',
  }
  const { house: next } = run({
    op: 'add',
    to: 'objects',
    item: { id: 'block', type: 'custom', position: [-3, -3], parts: [given] },
  })
  expect(object(next, 'block').parts).toEqual([
    { shape: 'box', size: [0.3, 0.3333, 1], at: [0.8415, 0, 0], rotate: [0, 0, 14.2857], surface: 'wood' },
  ] as never)
  expect(given.at[0]).toBe(Math.sin(1))
})
