import { describe, expect, test } from 'bun:test'
import { blankHouse } from '../src/house/blank'
import { checkHouse } from '../src/house/check'
import { applyOps } from '../src/house/edit'
import { columnsOf } from '../src/house/filled'
import { entries } from '../src/house/find'
import { placementWarnings, resolvePlace } from '../src/house/place'
import { MOST_WARNINGS, type Warning, WARNING_KINDS, warningLines } from '../src/house/problem'
import type { House, HouseObject, Part, Zone } from '../src/house/schema'
import { shellHouse } from '../src/house/shell'
import { testHouse } from './house'

const base = blankHouse('Test', { floor: 'Ground floor', room: 'Room' })
const [floor] = base.floors as [House['floors'][number]]
const south = floor.walls.reduce((a, b) => (a.from[1] + a.to[1] <= b.from[1] + b.to[1] ? a : b))
const [x0, y0] = [(south.from[0] + south.to[0]) / 2, south.from[1]]
const middle = Math.hypot(south.to[0] - south.from[0], south.to[1] - south.from[1]) / 2

const withOpening = (opening: object): House => {
  const house = structuredClone({ ...base, objects: [] as HouseObject[] })
  const wall = house.floors[0]!.walls.find(({ id }) => id === south.id)!
  wall.openings = [{ id: 'hole', at: middle, ...opening } as (typeof wall.openings)[number]]
  return house
}
const empty = withOpening({ type: 'window', width: 1.2, height: 1.3, sill: 0.9 })
const piece = (id: string, parts: Part[], more: Partial<HouseObject> = {}): HouseObject =>
  ({ id, type: 'custom', floor: floor.id, position: [x0, y0 + 2.5], rotation: 0, parts, ...more }) as HouseObject
const box = (size: Part['size'], at: Part['at'], more: Partial<Part> = {}): Part => ({
  shape: 'box',
  size,
  at,
  surface: 'oak',
  ...more,
})
const thing = (id: string, type: string, at: [number, number], more: Partial<HouseObject> = {}) =>
  ({ id, type, floor: floor.id, position: at, rotation: 0, ...more }) as HouseObject
const told = (house: House, ...objects: HouseObject[]) =>
  placementWarnings(
    { ...house, objects },
    objects.map(({ id }) => id),
  )

const arc: Part[] = [
  { shape: 'tube', path: [[-1, 0, 0], [-0.9, 0, 1.6], [0, 0, 2.1], [0.9, 0, 1.7]], thick: 0.03, surface: 'brass' }, // prettier-ignore
  { shape: 'cylinder', size: [0.4, 0.4, 0.05], at: [-1, 0, 0], surface: 'marble' },
]

describe('a piece made of parts is in the way only where a part of it is', () => {
  test('an arc lamp over a table, but not one whose foot is in it', () => {
    const table = thing('table', 'coffeetable', [x0, y0 + 2.5])
    expect(told(empty, piece('lamp', arc), table)).toEqual([])
    expect(told(empty, piece('lamp', arc, { position: [x0 + 1, y0 + 2.5] }), table)).toEqual([
      'lamp overlaps table: move one of them',
    ])
  })

  test('curtains around a window, but not a board before it', () => {
    const at: Partial<HouseObject> = { position: [x0, y0 + south.thickness / 2 + 0.1] }
    const sides = [box([0.3, 0.1, 2.3], [0.8, 0, 0], { mirror: 'x' }), box([1.9, 0.04, 0.04], [0, 0, 2.3])]
    expect(told(empty, piece('curtains', sides, at))).toEqual([])
    const [note] = told(empty, piece('board', [box([1.9, 0.1, 2.3], [0, 0, 0])], at))
    expect(note).toContain('board (2.3 m high) covers part of the window hole')
  })

  test('what lines a reveal is not in the wall, what is beside it is', () => {
    const at: Partial<HouseObject> = { position: [x0, y0] }
    expect(told(empty, piece('lining', [box([1.2, south.thickness, 0.02], [0, 0, 0.9])], at))).toEqual([])
    const [warning] = told(empty, piece('lining', [box([1.2, south.thickness, 0.02], [0.3, 0, 0.9])], at))
    expect(warning).toContain(`lining is partly inside the wall ${south.id}`)
  })

  test('a canopy over a door leaves it free; what stands before it or in it does not', () => {
    const house = withOpening({ type: 'door', width: 1, height: 2.1, sill: 0 })
    const canopy = [box([1.6, 0.8, 0.1], [0, 0, 2.2]), box([0.1, 0.1, 2.2], [0.75, 0, 0], { mirror: 'x' })]
    const near: [number, number] = [x0, y0 + south.thickness / 2 + 0.45]
    expect(told(house, piece('canopy', canopy, { position: near }))).toEqual([])
    const shelf = [box([0.9, 0.1, 2], [0, 0, 0])]
    for (const position of [near, [x0, y0] as [number, number]]) {
      expect(told(house, piece('shelf', shelf, { position })).join()).toContain('shelf blocks the door hole')
    }
  })

  test('a leaning beam and a bow of a long tube take only their own room', () => {
    const beam = [box([0.1, 0.1, 3], [-1, 0, 0], { rotate: [0, 45, 0] })]
    const low = thing('chest', 'cabinet', [x0 + 0.8, y0 + 2.5], { size: [0.4, 0.4, 0.5] })
    expect(told(empty, piece('beam', beam), low)).toEqual([])
    const under = thing('chest', 'cabinet', [x0 - 0.7, y0 + 2.5], { size: [0.4, 0.4, 0.5] })
    expect(told(empty, piece('beam', beam), under)).toEqual(['beam overlaps chest: move one of them'])
  })

  test('a free spot is still looked for by the size: no chair is put under the arc lamp', () => {
    const house = { ...empty, objects: [piece('lamp', arc)] }
    const { position } = resolvePlace(house, thing('chair', 'chair', [0, 0]), { room: floor.rooms[0]!.id })
    expect(Math.abs(position[0] - x0) > 1 || Math.abs(position[1] - (y0 + 2.5)) > 0.4).toBe(true)
  })

  test('mirrored, stretched and turned, columns stay where the parts are drawn', () => {
    const one = piece('one', [box([0.2, 0.2, 1], [0.9, 0, 0], { mirror: 'x' })], { size: [4, 0.2, 2], rotation: 90 })
    const columns = columnsOf(one)!
    expect(columns).toHaveLength(2)
    for (const { outline, low, high } of columns) {
      expect([low, high]).toEqual([0, 2])
      for (const [x, y] of outline) {
        expect(Math.abs(x - x0)).toBeCloseTo(0.1)
        expect(Math.abs(Math.abs(y - (y0 + 2.5)) - 1.8)).toBeCloseTo(0.2)
      }
    }
  })
})

describe('what a review found', () => {
  const ring: Part = {
    shape: 'tube',
    path: [[0.1, 0, 0], [0, 0.1, 0], [-0.1, 0, 0], [0, -0.1, 0]], // prettier-ignore
    thick: 0.02,
    closed: true,
    surface: 'brass',
  }

  test('a small ring fills something, and what fills nothing goes by its size', () => {
    expect(told(empty, piece('ring', [ring], { lift: floor.height + 0.1 })).join()).toContain('the ceiling is at')
    expect(told(empty, piece('ring', [ring], { position: [x0 - 1.5, y0], lift: 1 })).join()).toContain(
      'inside the wall',
    )
    const flat: Part = { shape: 'outline', outline: [[0, 0], [1, 0], [2, 0]], thick: 0.02, flat: true, surface: 'oak' } // prettier-ignore
    expect(columnsOf(piece('line', [flat]))).toBeUndefined()
  })

  test('stairs before a window cover it, and nothing hangs into the way up', () => {
    const { width, sill } = { width: 1.2, sill: 0.9 }
    const stairs = thing('stairs', 'stairs', [x0, y0 + 0.65], { rotation: 90 })
    expect(told(withOpening({ type: 'window', width, height: 1.3, sill }), stairs).join()).toContain(
      'covers part of the',
    )
    const [, , , ...more] = columnsOf(stairs)!
    const step = more[0]!
    const over: [number, number] = [(step.box[0] + step.box[2]) / 2, (step.box[1] + step.box[3]) / 2]
    const top = step.high - 1.9
    const shelf = thing('shelf', 'wallshelf', over, { size: [0.15, 0.3, 0.4], lift: top + 1 })
    expect(told(empty, stairs, shelf).join()).toContain('stairs overlaps shelf')
    const chest = thing('chest', 'cabinet', over, { size: [0.15, 0.3, top - 0.3] })
    expect(told(empty, stairs, chest).join()).not.toContain('overlaps')
  })

  test('before a door over a terrace, heights count from the terrace', () => {
    const house = withOpening({ type: 'door', width: 1, height: 2.1, sill: 0 })
    house.floors[0]!.elevation = 0.8
    const [w, e] = [x0 - 3, x0 + 3]
    const outline: [number, number][] = [[w, y0 - 4], [e, y0 - 4], [e, y0], [w, y0]] // prettier-ignore
    house.scene = {
      ...house.scene,
      zones: [{ id: 'terrace', name: 'Terrace', outline, surface: 'stone', elevation: 0.8 }],
    }
    const out = (id: string, parts: Part[]) => {
      const { floor: _, ...one } = piece(id, parts, { position: [x0, y0 - south.thickness / 2 - 0.4] })
      return told(house, one as HouseObject).join()
    }
    expect(out('bench', [box([1.8, 0.6, 0.85], [0, 0, 0])])).toContain('bench blocks the door')
    expect(out('canopy', [box([1.8, 0.6, 0.1], [0, 0, 2.15])])).not.toContain('blocks')
  })

  test('a board that slopes across its shorter side is low only at one end', () => {
    const awning = piece('awning', [box([3, 2, 0.05], [0, 0, 2.2], { rotate: [30, 0, 0] })])
    const columns = columnsOf(awning)!
    const north = columns.filter(({ box: [, s] }) => s > y0 + 2.5 + 0.5)
    expect(Math.min(...north.map(({ low }) => low))).toBeGreaterThan(2.4)
    expect(Math.min(...columns.map(({ low }) => low))).toBeLessThan(1.8)
  })

  test('long and leaning parts have a limit, and two such pieces are compared at once', () => {
    const path = Array.from({ length: 200 }, (_, i): [number, number, number] => [i % 2 ? 40 : -40, i / 10, 1])
    expect(columnsOf(piece('zigzag', [{ shape: 'tube', path, sharp: true, thick: 0.02, surface: 'oak' }]))!.length).toBeLessThan(450) // prettier-ignore
    const panel = [box([4, 0.05, 4], [0.5, 0, 0], { rotate: [0, 45, 0], mirror: 'x' })]
    const [a, b] = [piece('a', panel), piece('b', panel, { position: [x0, y0 + 2.8] })]
    const began = performance.now()
    told(empty, a, b)
    expect(performance.now() - began).toBeLessThan(500)
  })
})

test('a lamp hangs at its outlet, and two lamps in one spot are still two', () => {
  const at: [number, number] = [x0, y0 + 2.5]
  expect(told(empty, thing('outlet', 'lampoutlet', at), thing('lamp', 'pendant', at))).toEqual([])
  expect(told(empty, thing('a', 'pendant', at), thing('b', 'pendant', at))).toEqual([
    'a hangs in the same spot as b: move one of them',
  ])
})

describe('many warnings', () => {
  const of = (kind: Warning['kind'], n: number): Warning[] =>
    Array.from({ length: n }, (_, i) => ({ kind, id: `${kind}-${i}`, message: `${kind}-${i} is wrong` }))

  test('up to a few are told one by one', () => {
    const few = of('wall', MOST_WARNINGS)
    expect(warningLines(few)).toEqual(few.map(({ message }) => message))
  })

  test('more are told by their kind, what matters most first', () => {
    expect(warningLines([...of('window', 1), ...of('overlap', 300), ...of('door', 2)])).toEqual([
      'door (2): door-0, door-1; the first: door-0 is wrong',
      'overlap (300): overlap-0, overlap-1, overlap-2, overlap-3, overlap-4, …; the first: overlap-0 is wrong',
      'window (1): window-0 is wrong',
    ])
  })

  test('every warning of a house has a kind, and an edit hands them out as data', () => {
    const objects = [thing('sofa', 'sofa', [x0, y0]), thing('bed', 'bed', [x0, y0 + 0.5], { surface: 'velvett' })]
    const found = checkHouse({ ...empty, objects })
    expect(found.length).toBeGreaterThan(2)
    for (const { kind } of found) expect(WARNING_KINDS).toContain(kind!)
    const { wrong, warnings } = applyOps({ ...empty, objects }, [{ op: 'set', id: 'sofa', name: 'Sofa' }])
    expect(wrong.map(({ message }) => message)).toEqual(warnings)
    expect(new Set(wrong.map(({ id }) => id))).toEqual(new Set(['sofa']))
  })
})

describe('after a change of a large house only what may be new is looked at', () => {
  /** The long way: the whole house before and after it, each warning held against all others. */
  const slowly = (before: House, after: House, ids: string[]): string[] => {
    const all = (house: House) => entries(house).map(({ id }) => id)
    const own = placementWarnings(after, ids)
    const old = placementWarnings(before, all(before))
    const read = (text: string) => text.split(/(\d+(?:\.\d+)?)/)
    const isSame = (a: string, b: string) => {
      const [x, y] = [read(a), read(b)]
      return (
        x.length === y.length && x.every((part, i) => part === y[i] || (i % 2 > 0 && Math.abs(+part - +y[i]!) < 0.011))
      )
    }
    const others = placementWarnings(after, [...ids, ...all(after)])
    return [...own, ...others.filter((text) => !own.includes(text) && !old.some((one) => isSame(one, text)))]
  }
  const rect = (w: number, s: number, e: number, n: number) => [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
  const zone = (outline: number[][], more: object = {}) => ({
    op: 'add',
    to: 'zones',
    item: { name: 'Area', surface: 'grass', outline, ...more },
  })
  const lid: Part[] = [
    { ...box([0.8, 0.6, 0.5], [0, 0, 0]), name: 'chest' },
    { ...box([0.8, 0.05, 0.5], [0, -0.33, 0]), joint: { name: 'door', at: [-0.4, -0.33, 0], turn: -100 } },
  ]
  /** The garden full of things, some of them beyond it, some in the way of doors and of each other. */
  const garden = (house: House): House => {
    const [w, s, e, n] = house.scene.plot
    for (let i = 0; i < 60; i++) {
      const at: [number, number] = [
        w - 3 + (i % 10) * ((e - w + 6) / 9),
        s - 3 + Math.floor(i / 10) * ((n - s + 6) / 5),
      ]
      const type = ['tree', 'bench', 'custom', 'car'][i % 4]!
      house.objects.push({
        id: `out-${i}`,
        type,
        position: at,
        rotation: (i % 3) * 90,
        ...(type === 'custom' && { parts: lid }),
      })
    }
    return house
  }
  const raised = (house: House): House => {
    const [w, s, e] = house.scene.plot
    house.scene.zones.push({ id: 'high', name: 'High', surface: 'grass', outline: rect(w, s, e, s + 4), elevation: 0.6 } as Zone) // prettier-ignore
    return house
  }
  const houses: Record<string, House> = {
    'a furnished house': garden(testHouse('en')),
    'one with a raised terrace': raised(garden(testHouse('en'))),
    'a room in the garden': garden(structuredClone(base)),
  }
  for (const [name, house] of Object.entries(houses)) {
    const [w, s, e, n] = house.scene.plot
    const [wall] = house.floors[0]!.walls
    const opening = house.floors[0]!.walls.flatMap(({ openings }) => openings)[0]
    const changes: Record<string, object[]> = {
      'an area in the garden': [zone(rect(w, s, e, s + 2))],
      'one beyond it': [zone(rect(w - 30, s - 30, e + 30, n + 30))],
      'one a little beyond it': [zone(rect(w - 1, s, e, n))],
      'a raised one': [zone(rect(w, s, e, n), { elevation: 0.9 })],
      'a flat one on a raised one': [zone(rect(w + 1, s + 1, e, s + 3))],
      'two and a tree': [
        zone(rect(w, s, e, 0)),
        zone(rect(w, s, 0, n), { elevation: 0.2 }),
        { op: 'add', to: 'objects', item: { type: 'tree', position: [w + 1, s + 1] } },
      ],
      'an area gone': house.scene.zones.map(({ id }) => ({ op: 'remove', id })),
      'a thicker wall': [{ op: 'set', id: wall!.id, item: { thickness: 0.6 } }],
      'a wider opening': opening ? [{ op: 'set', id: opening.id, item: { width: opening.width + 0.4 } }] : [],
      'a roof': [{ op: 'add', to: 'roofs', item: { type: 'flat', rect: [0, 0, 5, 5], eaves: 1.5 } }],
    }
    test(`${name}: the same warnings as when all of it is`, () => {
      let some = 0
      for (const [what, ops] of Object.entries(changes)) {
        if (!ops.length) continue
        const { house: after, changed, warnings } = applyOps(house, ops)
        const long = slowly(house, after, changed)
        expect([what, ...warnings]).toEqual([what, ...long])
        some += long.length
      }
      expect(some).toBeGreaterThan(0)
    })
  }

  test('pre-existing indoor faults and blocked swings match checking the whole house', () => {
    const house = structuredClone(testHouse('en'))
    const sofa = house.objects.find((o) => o.id === 'sofa')!
    house.objects.push(
      { id: 'in-wall', type: 'chair', floor: 'ground', position: [0.05, 2], rotation: 0 },
      { id: 'in-wall-2', type: 'chair', floor: 'ground', position: [0.05, 2.04], rotation: 0 },
      { id: 'door-block', type: 'dresser', floor: 'ground', position: [5.3, 1.0], rotation: 0 },
      { id: 'low-lamp', type: 'pendant', floor: 'ground', position: sofa.position, rotation: 0, lift: 1.8 },
    )
    const {
      house: after,
      changed,
      warnings,
    } = applyOps(house, [{ op: 'add', to: 'ground', item: { kind: 'wall', id: 'div', from: [2.5, 0], to: [2.5, 8] } }])
    expect(warnings).toEqual(slowly(house, after, changed))
  })

  test('a thing called "wall" is not taken for a wall', () => {
    const house = shellHouse('Shell', { size: [6, 4] })
    house.objects = [thing('wall', 'chair', [0.48, 2]), thing('a', 'chair', [0.2, 2])].map((one) => ({
      ...one,
      floor: house.floors[0]!.id,
    }))
    const { warnings } = applyOps(house, [
      { op: 'set', id: 'wall', position: [3, 2] },
      { op: 'set', id: 'g-east', thickness: 0.25 },
    ])
    const before = placementWarnings(house, ['wall', 'a'])
    expect(before).toHaveLength(2)
    expect(before.join()).toContain('overlaps')
    expect(before.join()).toContain('g-west')
    expect(warnings).toEqual([])
  })
})
