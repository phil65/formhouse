import { describe, expect, test } from 'bun:test'
import { applyOps, EditError, type Op } from '../src/house/edit'
import { find } from '../src/house/find'
import { besideIt, lineLength } from '../src/house/lines'
import { names } from '../src/house/names'
import { byRoom, capacity, longest, powerOf, usualFuse, wattsOf, wireFor } from '../src/house/power'
import type { House, HouseObject } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'
import { testHouse } from './house'

const empty = (): House => ({ ...testHouse('en'), objects: [] })
const at = (id: string, type: string, room: string, against: string, more = {}): Op =>
  ({ op: 'add', to: 'objects', item: { id, type, place: { room, against }, ...more } }) as Op
const cable = (id: string, ...stops: string[]): Op => ({ op: 'add', to: 'lines', item: { id, type: 'power', stops } })
const run = (house: House, ...ops: Op[]) => applyOps(house, ops).house
const problems = (house: House, ...ops: Op[]): string => {
  try {
    applyOps(house, ops)
  } catch (error) {
    if (error instanceof EditError) return error.problems.join('\n')
    throw error
  }
  return ''
}
const only = (house: House) => powerOf(house).circuits[0]!
const kinds = (house: House) => only(house).troubles.map((trouble) => trouble.kind)

/** A fuse box, a socket each in two rooms and one upstairs. */
const wired = () =>
  run(
    empty(),
    at('box', 'fusebox', 'hall', 'north'),
    at('s1', 'socket', 'living', 'north'),
    at('s2', 'socket', 'living', 'west'),
    at('s3', 'socket', 'kitchen', 'north'),
    cable('c1', 'box', 's1'),
    cable('c2', 's1', 's2'),
    cable('c3', 'box', 's3'),
  )

describe('what things take', () => {
  const custom = (name: string, power?: number) => wattsOf({ type: 'custom', name, power } as HouseObject)

  test('is said, usual for the type, or guessed from the name', () => {
    expect(wattsOf({ type: 'washer' } as HouseObject)).toEqual({ watts: 2200, guessed: true })
    expect(wattsOf({ type: 'washer', power: 1800 } as HouseObject)).toEqual({ watts: 1800, guessed: false })
    expect(wattsOf({ type: 'sofa', name: 'Backofen' } as HouseObject).watts).toBe(0)
    expect(custom('Geschirrspüler').watts).toBe(2200)
    expect(custom('Föhn').watts).toBe(2000)
    expect(custom('Haartrockner').watts).toBe(2000)
    expect(custom('Wäschetrockner').watts).toBe(2500)
    expect(custom('Omas Kühlschrank').watts).toBe(120)
    expect(custom('Balkonkraftwerk').watts).toBe(-800)
    expect(custom('Backofen', 0)).toEqual({ watts: 0, guessed: false })
  })

  test('is not taken from a material, nor for a machine from something small', () => {
    for (const name of [
      'Wrought iron bed',
      'Coat hooks, cast iron',
      'Phone holder with iron foot',
      'Handy-Ladestation',
      'Automower-Ladestation',
      'Kettlebell',
    ])
      expect({ name, watts: custom(name).watts }).toEqual({ name, watts: 0 })
    for (const name of ['Iron', 'Steam iron', 'Bügeleisen']) expect(custom(name).watts).toBe(2400)
    for (const name of ['Kettle', 'Tea kettle, blue', 'Wasserkocher']) expect(custom(name).watts).toBe(2200)
    for (const name of ['Wallbox', 'Ladestation', 'E-Auto-Ladestation', 'Ladestation für das Elektroauto'])
      expect(custom(name).watts).toBe(11000)
  })

  test('is nothing for furniture that is only called like it', () => {
    for (const name of [
      'Kaffeetisch',
      'Waschmaschinenschrank',
      'Coffee table',
      'Fernsehschrank',
      'Kaffeetasse',
      'Vase',
    ])
      expect(custom(name).watts).toBe(0)
  })
})

describe('circuits', () => {
  test('are what cables join; at the fuse box every cable is one of its own', () => {
    const { circuits, loose, bare } = powerOf(wired())
    expect(circuits).toEqual([])
    expect(bare).toEqual([])
    expect(loose.map((group) => group.outlets.toSorted())).toEqual([['s1', 's2'], ['s3']])
    const [c1, c2] = wired().lines!.map((line) => lineLength(line.path))
    expect(loose[0]!.length!).toBeCloseTo(c1! + c2!, 1)
  })

  test('one outlet is enough to say to which fuse all of them belong', () => {
    const house = run(wired(), { op: 'add', to: 'circuits', item: { name: 'Living room', outlets: ['s2'] } })
    expect(house.circuits).toEqual([{ name: 'Living room', id: 'living-room', fuse: 16, wire: 1.5 }])
    const { circuits, loose } = powerOf(house)
    expect(circuits[0]!.outlets.toSorted()).toEqual(['s1', 's2'])
    expect(circuits[0]!.lines.toSorted()).toEqual(['c1', 'c2'])
    expect(loose).toHaveLength(1)
  })

  test('a cable that only goes past a socket another one ends at does not join them', () => {
    const house = run(wired(), cable('past', 'box', 's1', 's3'))
    // c1 ends at s1, so the new one is for s3 only.
    expect(powerOf(house).loose.map((group) => group.outlets.toSorted())).toEqual([['s1', 's2'], ['s3']])
  })

  test('one cable through several outlets joins them', () => {
    const house = run(
      empty(),
      at('box', 'fusebox', 'hall', 'north'),
      at('s1', 'socket', 'living', 'north'),
      at('s2', 'socket', 'living', 'west'),
      cable('c', 'box', 's1', 's2'),
    )
    expect(powerOf(house).loose.map((group) => group.outlets.toSorted())).toEqual([['s1', 's2']])
  })

  test('go away with their name, and outlets and devices forget what is gone', () => {
    const house = run(wired(), at('tv', 'tv', 'living', 'south', { outlet: 's2' }), {
      op: 'add',
      to: 'circuits',
      item: { id: 'f1', name: 'Living', outlets: ['s1'] },
    })
    const without = run(house, { op: 'remove', id: 'f1' })
    expect(without).not.toHaveProperty('circuits')
    expect(find(without, 's1', 'object')!.item).not.toHaveProperty('circuit')
    expect(find(run(house, { op: 'remove', id: 's2' }), 'tv', 'object')!.item).not.toHaveProperty('outlet')
    const other = run(house, { op: 'set', id: 's2', item: { type: 'lightswitch' } })
    expect(find(other, 'tv', 'object')!.item).not.toHaveProperty('outlet')
    // With the floor everything on it.
    expect(validateHouse(run(house, { op: 'remove', id: 'upper' }))).toEqual([])
  })

  test('called like a room leaves the room its name', () => {
    const house = run(wired(), { op: 'add', to: 'circuits', item: { id: 'f1', name: 'Kitchen', outlets: ['s3'] } })
    expect(find(house, 'Kitchen')!.kind).toBe('room')
    expect(names(house).get('kitchen')).toBe('Kitchen')
    expect(names(house).get('f1')).toBe('Kitchen')
  })

  test('refuses what does not fit together', () => {
    const house = wired()
    const add = (item: Record<string, unknown>): Op => ({ op: 'add', to: 'circuits', item })
    const set = (id: string, item: Record<string, unknown>): Op => ({ op: 'set', id, item })
    expect(problems(house, add({ name: 'A', fuse: 17 }))).toContain('fuse must be one of')
    expect(problems(house, add({ name: 'A', outlets: ['nope'] }))).toContain('No object "nope"')
    expect(problems(house, set('s1', { circuit: 'nope' }))).toContain('circuit must be the id of a circuit')
    expect(problems(house, set('s1', { power: 100 }))).toContain('power belongs to what is plugged in')
    expect(problems(house, set('box', { circuit: 'x' }))).toContain('all of them begin there')
    expect(problems(house, at('tv', 'tv', 'living', 'south', { outlet: 'box' }))).toContain('outlet must be the id of')
    expect(problems(house, at('tv', 'tv', 'living', 'south', { power: 1e9 }))).toContain('power must be a number')
  })
})

describe('devices', () => {
  test('are at the nearest socket of their room, or where somebody said', () => {
    const house = run(
      wired(),
      at('fridge', 'fridge', 'kitchen', 'north'),
      at('lamp', 'pendant', 'kitchen', 'north'),
      at('shelf', 'shelf', 'kitchen', 'east'),
      at('tv', 'tv', 'living', 'west', { outlet: 's1' }),
    )
    const { devices, unplugged } = powerOf(house)
    expect(devices.get('fridge')).toMatchObject({ outlet: 's3', chosen: false, watts: 120 })
    expect(devices.get('tv')).toMatchObject({ outlet: 's1', chosen: true })
    expect(devices.has('shelf')).toBe(false)
    // A lamp on the ceiling needs its own outlet there.
    expect(unplugged).toEqual(['lamp'])
  })

  test('a cable that ends at a lamp or a stove needs no socket', () => {
    const house = run(
      empty(),
      at('box', 'fusebox', 'hall', 'north'),
      at('stove', 'stove', 'kitchen', 'north'),
      cable('c', 'box', 'stove'),
    )
    expect(powerOf(house).devices.get('stove')).toMatchObject({ outlet: 'stove' })
    const named = run(house, {
      op: 'add',
      to: 'circuits',
      item: { name: 'Stove', phases: 3, wire: 2.5, outlets: ['stove'] },
    })
    expect(only(named)).toMatchObject({ load: 10000, troubles: [], devices: ['stove'] })
    expect(
      kinds(
        run(
          named,
          { op: 'set', id: 'stove', item: { circuit: 'stove-2' } },
          { op: 'set', id: 'stove-2', item: { phases: 1 } },
        ),
      ),
    ).toEqual(['device'])
  })

  test('in the garden only what somebody has thought of', () => {
    const outside = (more: object): Op => ({
      op: 'add',
      to: 'objects',
      item: { id: 'lamp', type: 'streetlamp', position: [-5, -5], ...more },
    })
    expect(powerOf(run(wired(), outside({}))).devices.size).toBe(0)
    expect(powerOf(run(wired(), outside({ power: 15 }))).unplugged).toEqual(['lamp'])
    expect(powerOf(run(wired(), outside({ outlet: 's1' }))).devices.get('lamp')).toMatchObject({
      outlet: 's1',
      watts: 10,
    })
  })
})

describe('cables side by side', () => {
  const wall = (x: number, z = 0.3) => [x, 0, z]
  /** Sockets on one wall, cables given by their corners; the fuse box at 1 m. */
  const along = (sockets: Record<string, number>, lines: Record<string, number[][]>): House => {
    const base = empty()
    const [floor] = base.floors
    const south = { id: 'long', from: [0, -0.1], to: [40, -0.1], thickness: 0.2, exterior: true, openings: [] }
    const outline = [
      [0, -0.1],
      [40, -0.1],
      [40, 4],
      [0, 4],
    ]
    const room = { id: 'hall', name: 'Hall', outline, floor: 'wood', walls: '#fff' }
    const thing = (id: string, type: string, x: number) => ({
      id,
      type,
      floor: floor!.id,
      position: [x, 0.01],
      rotation: 180,
    })
    const house = {
      ...base,
      roofs: [],
      floors: [{ ...floor!, walls: [south], rooms: [room] }],
      objects: [
        { ...thing('box', 'fusebox', 1), lift: 0 },
        ...Object.entries(sockets).map(([id, x]) => thing(id, 'socket', x)),
      ],
      lines: Object.entries(lines).map(([id, path]) => ({
        id,
        type: 'power',
        floor: floor!.id,
        path,
        state: 'guessed',
      })),
    } as unknown as House
    expect(validateHouse(house)).toEqual([])
    return house
  }

  test('a way does not change over to the cable beside it', () => {
    const house = along(
      { s1: 3, s2: 4 },
      // The second one goes a long way round, and past the first socket.
      { c1: [wall(1), wall(3)], c2: [wall(1), wall(1, 2), wall(12, 2), wall(12), wall(2), wall(4)] },
    )
    const all = run(house, { op: 'add', to: 'circuits', item: { id: 'f', name: 'F', outlets: ['s1', 's2'] } })
    expect(only(all).length!).toBeCloseTo(1.7 + 11 + 1.7 + 8, 1)
    expect(kinds(all)).toEqual(['long'])
    const past = along({ s1: 3, s2: 12 }, { c1: [wall(1), wall(3)], c2: [wall(1), wall(12)] })
    expect(powerOf(past).loose.map(({ outlets }) => outlets)).toEqual([['s1'], ['s2']])
  })

  test('two branches from the same place both hang on the trunk', () => {
    const house = along(
      { s1: 10, s2: 5, s3: 7 },
      {
        trunk: [wall(1), wall(1, 2), wall(10, 2), wall(10)],
        left: [wall(6, 2), wall(6, 1), wall(5, 1), wall(5)],
        right: [wall(6, 2), wall(6, 1), wall(7, 1), wall(7)],
      },
    )
    const { loose } = powerOf(house)
    expect(loose.map(({ outlets }) => outlets.toSorted())).toEqual([['s1', 's2', 's3']])
    expect(loose[0]!.length!).toBeCloseTo(1.7 + 9 + 1.7, 1)
  })

  test('two fuses on one cable both know its length', () => {
    const house = run(
      along({ s1: 3, s2: 9 }, { c: [wall(1), wall(9)] }),
      { op: 'add', to: 'circuits', item: { id: 'a', name: 'A', outlets: ['s1'] } },
      { op: 'add', to: 'circuits', item: { id: 'b', name: 'B', outlets: ['s2'] } },
    )
    expect(powerOf(house).circuits.map(({ length }) => Math.round(length!))).toEqual([2, 8])
  })

  test('where no wire is thick enough none is named', () => {
    const far = along({ s1: 39 }, { c: [wall(1), wall(1, 2), wall(39, 2), wall(20, 2), wall(20), wall(39)] })
    const circuit = { id: 'f', name: 'F', fuse: 63, wire: 16, outlets: ['s1'] }
    const [trouble, ...more] = only(run(far, { op: 'add', to: 'circuits', item: circuit })).troubles
    expect([trouble!.kind, more]).toEqual(['long', []])
    expect(trouble).not.toHaveProperty('wire')
  })
})

test('another type takes along only what fits it', () => {
  const house = run(
    wired(),
    { op: 'add', to: 'circuits', item: { id: 'f', name: 'F' } },
    at('tv', 'tv', 'living', 'south', { outlet: 's1' }),
    at('stove', 'stove', 'kitchen', 'north', { circuit: 'f', power: 0 }),
  )
  // Wired to a fuse it is listed there, also while it takes nothing.
  expect(only(house)).toMatchObject({ outlets: ['stove'], devices: ['stove'], load: 0 })
  expect(
    find(run(house, { op: 'set', id: 'tv', item: { type: 'socket' } }), 'tv', 'object')!.item.outlet,
  ).toBeUndefined()
  const box = run(house, { op: 'set', id: 'stove', item: { type: 'fusebox' } })
  expect(find(box, 'stove', 'object')!.item.circuit).toBeUndefined()
})

test('without a fuse the sockets of a room belong together, what takes much stays alone', () => {
  const house = run(
    empty(),
    at('box', 'fusebox', 'hall', 'north'),
    at('k1', 'socket', 'kitchen', 'north'),
    at('k2', 'socket', 'kitchen', 'east'),
    at('k3', 'socket', 'kitchen', 'south'),
    at('l1', 'socket', 'living', 'north'),
    at('stove', 'stove', 'kitchen', 'north', { outlet: 'k3' }),
    at('fridge', 'fridge', 'kitchen', 'north', { outlet: 'k1' }),
    ...['k1', 'k2', 'k3', 'l1'].map((id) => cable(`to-${id}`, 'box', id)),
  )
  expect(powerOf(house).loose).toHaveLength(4)
  const rooms = byRoom(house)
  expect(rooms.map(({ outlets }) => outlets)).toEqual([['k1', 'k2'], ['k3'], ['l1']])
  expect(rooms[0]).toMatchObject({ devices: ['fridge'], load: 120, lines: ['to-k1', 'to-k2'] })
  // What was found for the house stays as it is.
  expect(powerOf(house).loose[0]!.outlets).toEqual(['k1'])
})

describe('a socket for something', () => {
  test('is on the nearest wall, not in a door and not where one is already', () => {
    let house = run(empty(), at('fridge', 'fridge', 'kitchen', 'north'), at('lamp', 'floorlamp', 'hall', 'west'))
    for (const id of ['fridge', 'fridge', 'lamp', 'lamp']) {
      const object = find(house, id, 'object')!.item
      const spot = besideIt(house, object)!
      const {
        house: next,
        changed,
        warnings,
      } = applyOps(house, [{ op: 'add', to: 'objects', item: { type: 'socket', floor: object.floor, ...spot } }])
      expect(warnings).toEqual([])
      const socket = find(next, changed[0]!, 'object')!.item
      expect(Math.hypot(...socket.position.map((n, i) => n - object.position[i]!))).toBeLessThan(1.2)
      house = next
    }
    expect(powerOf(house).unplugged).toEqual([])
    const places = house.objects.filter((o) => o.type === 'socket').map((o) => o.position.join())
    expect(new Set(places).size).toBe(4)
  })

  test('there is none in the garden', () => {
    const house = run(empty(), {
      op: 'add',
      to: 'objects',
      item: { id: 'lamp', type: 'streetlamp', position: [-5, -5] },
    })
    expect(besideIt(house, house.objects[0]!)).toBeUndefined()
  })
})

describe('fuse and wire', () => {
  const house = (circuit: object, ...devices: [string, number][]) =>
    run(
      wired(),
      { op: 'add', to: 'circuits', item: { id: 'f', name: 'F', outlets: ['s1'], ...circuit } },
      ...devices.map(([id, power]) => at(id, 'floorlamp', 'living', 'north', { power, outlet: 's1' })),
    )

  test('what they stand', () => {
    expect(capacity({ fuse: 16 })).toBe(3680)
    expect(capacity({ fuse: 16, phases: 3 })).toBe(11040)
    // The numbers of the usual tables: 1.5 mm² with 16 A about 18 m, 2.5 mm² about 30 m.
    expect(longest({ fuse: 16, wire: 1.5 })).toBeCloseTo(18.1, 1)
    expect(longest({ fuse: 16, wire: 2.5 })).toBeCloseTo(30.2, 1)
    expect(wireFor(16)).toBe(1.5)
    expect(wireFor(16, 25)).toBe(2.5)
    expect(wireFor(20)).toBe(2.5)
    expect(wireFor(16, 25, 3)).toBe(1.5)
  })

  test('says what is too much', () => {
    expect(kinds(house({ wire: 4 }, ['a', 2000], ['b', 1500]))).toEqual([])
    expect(kinds(house({ wire: 4 }, ['a', 2000], ['b', 2000]))).toEqual(['sum'])
    expect(kinds(house({ wire: 4 }, ['a', 5000], ['b', 2000]))).toEqual(['device'])
    expect(kinds(house({ wire: 1.5, fuse: 25 }))).toEqual(['thin'])
  })

  test('a long way needs a thicker wire', () => {
    const { length } = only(house({}))
    expect(length!).toBeGreaterThan(0)
    const far = house({})
    // The same cable with a detour of 30 m.
    const line = far.lines!.find((one) => one.id === 'c1')!
    const [first, ...rest] = line.path
    const detour = run(far, {
      op: 'set',
      id: 'c1',
      item: { path: [first!, [first![0], first![1] + 15, first![2]], first!, ...rest] },
    })
    expect(only(detour).length!).toBeCloseTo(length! + 30, 1)
    expect(only(detour).troubles).toMatchObject([{ kind: 'long' }])
  })

  test('what feeds in is no relief for the cable', () => {
    const balcony = house({ wire: 4 }, ['heater', 4000], ['panels', -800])
    expect(only(balcony)).toMatchObject({ load: 4000, feed: 800 })
    expect(kinds(balcony)).toEqual(['device'])
    // Up to 800 W it may hang where other things do, more only alone.
    expect(kinds(house({ wire: 4 }, ['tv', 100], ['panels', -800]))).toEqual([])
    expect(kinds(house({ wire: 4 }, ['tv', 100], ['panels', -2000]))).toEqual(['fed'])
    expect(kinds(house({ wire: 4 }, ['panels', -2000]))).toEqual([])
    expect(kinds(house({ wire: 4 }, ['panels', -5000]))).toEqual(['overfed'])
  })

  test('a new one gets what its devices need', () => {
    const { loose, devices } = powerOf(run(wired(), at('stove', 'stove', 'kitchen', 'north')))
    expect(loose.map((group) => usualFuse(group, devices))).toMatchObject([{ fuse: 16 }, { fuse: 16, phases: 3 }])
  })
})
