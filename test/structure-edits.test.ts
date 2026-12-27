import { expect, test } from 'bun:test'
import example from './house.json'
import { blankHouse } from '../src/house/blank'
import { objectSize } from '../src/house/catalog'
import { EditError, applyOps } from '../src/house/edit'
import { stairOpenings } from '../src/house/place'
import { floorElevation } from '../src/house/plan'
import { roofHeight } from '../src/house/roof'
import type { House, P2, Part } from '../src/house/schema'

const house = example as unknown as House

test('raising a floor moves roofs above and stairs along, and openings under low eaves warn (#7, #13)', () => {
  const wallHeight = (h: House, floor: string) => roofHeight(h.roofs[0]!, 5, 0) - floorElevation(h, floor)

  const raised = applyOps(house, [{ op: 'set', id: 'ground', height: 3.2 }])
  expect(raised.house.roofs[0]!.eaves).toBeCloseTo(5.0, 2)
  expect(raised.house.roofs[1]!.eaves).toBeCloseTo(3.35, 2)
  expect(wallHeight(raised.house, 'upper')).toBeCloseTo(wallHeight(house, 'upper'), 2)
  expect(raised.warnings).toEqual([])
  const stairs = raised.house.objects.find((o) => o.type === 'stairs')!
  expect(objectSize(stairs)[2]).toBeCloseTo(3.45, 2)

  // Raising the upper floor leaves the lower garage roof untouched.
  const upperRaised = applyOps(house, [{ op: 'set', id: 'upper', height: 3.0 }])
  expect(upperRaised.house.roofs[0]!.eaves).toBeCloseTo(4.9, 2)
  expect(upperRaised.house.roofs[1]!.eaves).toBeCloseTo(2.75, 2)

  // Explicit eaves in the same edit win over automatic adjustment.
  const explicitEaves = applyOps(blankHouse('Test', { floor: 'Ground', room: 'Room' }), [
    { op: 'set', id: 'ground', height: 3.2 },
    { op: 'set', id: 'roof', eaves: 3.0 },
  ])
  expect(explicitEaves.house.roofs[0]!.eaves).toBe(3.0)

  // Before it, too; and what moved along is told.
  const eavesFirst = applyOps(house, [
    { op: 'set', id: 'main-roof', eaves: 5.2 },
    { op: 'set', id: 'ground', height: 3.2 },
  ])
  expect(eavesFirst.house.roofs.map((r) => r.eaves)).toEqual([5.2, 3.35])
  expect(raised.changed.toSorted()).toEqual(['garage-roof', 'ground', 'main-roof', 'stairs'])

  // A flat on the third storey goes up with the storeys below it, and its roof with it.
  const flat = {
    ...house,
    building: { storey: 3, storeys: 4, rect: [0, 0, 10, 8] },
    floors: house.floors.slice(1),
    objects: [],
    roofs: [{ ...house.roofs[0]!, eaves: 10.3 }],
  } as House
  const above = (h: House) => h.roofs[0]!.eaves - floorElevation(h, 'upper')
  const higher = applyOps(flat, [{ op: 'set', id: 'upper', height: flat.floors[0]!.height + 0.4 }]).house
  expect(above(higher)).toBeCloseTo(above(flat) + 0.4, 2)

  // Single-storey house: raising ground raises its roof too.
  const high = applyOps(blankHouse('Test', { floor: 'Ground', room: 'Room' }), [
    { op: 'set', id: 'ground', height: 3.2 },
  ])
  expect(wallHeight(high.house, 'ground')).toBeGreaterThanOrEqual(3.2)

  // Adding a window or glassdoor under low eaves warns with the free height.
  for (const type of ['window', 'glassdoor']) {
    const r = applyOps(house, [{ op: 'add', to: 'u-south', item: { type, id: 'new' } }])
    expect(r.warnings.join()).toContain('roof slope leaves only')
  }
})

test('a floor that is raised by its elevation takes the roofs over it along, and the stairs reach it', () => {
  const eaves = (h: House) => h.roofs.map((roof) => roof.eaves)
  const steps = (h: House, id = 'stairs') => objectSize(h.objects.find((o) => o.id === id)!)[2]
  const set = (from: House, item: object, ...more: object[]) => applyOps(from, [{ op: 'set', ...item }, ...more])

  // The whole house half a metre higher, and back.
  const high = set(house, { id: 'ground', elevation: 0.65 })
  expect(floorElevation(high.house, 'upper')).toBeCloseTo(floorElevation(house, 'upper') + 0.5)
  expect(eaves(high.house)).toEqual([4.9, 3.25])
  expect(high.changed).toEqual(['ground', 'main-roof', 'garage-roof'])
  expect(high.warnings).toEqual([])
  expect(eaves(set(high.house, { id: 'ground', elevation: null }).house)).toEqual(eaves(house))
  // Only what is said about the roof itself counts more, and a floor that is higher and lower at once stays as it is.
  expect(eaves(set(house, { id: 'ground', elevation: 0.65 }, { op: 'set', id: 'main-roof', eaves: 5 }).house)[0]).toBe(
    5,
  )
  expect(eaves(set(house, { id: 'upper', elevation: 2.8, height: 2.7 }).house)).toEqual([4.4, 2.75])

  const upper = set(house, { id: 'upper', elevation: 3.2 })
  expect(eaves(upper.house)).toEqual([4.6, 2.75])
  expect(steps(upper.house)).toBeCloseTo(steps(house) + 0.2)
  expect(upper.warnings).toEqual([])
  const deep = applyOps(house, cellar).house
  const deeper = set(deep, { id: 'cellar', elevation: -2.6 }).house
  expect(steps(deeper, 'c-stairs')).toBeCloseTo(steps(deep, 'c-stairs') + 0.3)
  expect(eaves(deeper)).toEqual(eaves(house))

  // What was on top and becomes the cellar leaves the roof where it is.
  const start = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const attic = applyOps(start, [
    { op: 'add', to: 'floors', item: { id: 'low', height: 2.2 } },
    { op: 'set', id: 'roof', eaves: 3 },
  ]).house
  expect(eaves(set(attic, { id: 'low', elevation: -2.3 }).house)).toEqual([3])
})

test('stairs match floor-to-floor height and warn when an explicit height differs (#7)', () => {
  const twoFloor = applyOps(blankHouse('Test', { floor: 'Ground', room: 'Room' }), [
    { op: 'add', to: 'floors', item: { id: 'upper', name: 'Upper' } },
    { op: 'add', to: 'objects', item: { type: 'stairs', room: 'room-1', against: 'west' } },
  ])
  const added = twoFloor.house.objects.find((o) => o.type === 'stairs')!
  const rise = floorElevation(twoFloor.house, 'upper') - floorElevation(twoFloor.house, 'ground')
  expect(objectSize(added)[2]).toBeCloseTo(rise, 2)
  expect(twoFloor.warnings).toEqual([])

  // Nothing is above the ground floor, and no stairs lead up to a cellar.
  const cellar = applyOps(blankHouse('Test', { floor: 'Ground', room: 'Room' }), [
    { op: 'add', to: 'floors', item: { id: 'cellar', height: 2.2, elevation: -2.3 } },
    { op: 'add', to: 'objects', item: { type: 'stairs', room: 'room-1', against: 'west' } },
  ])
  expect(cellar.warnings).toEqual([])

  const short = applyOps(house, [{ op: 'set', id: 'stairs', size: [0.95, 3.2, 1.2] }])
  expect(short.warnings.join()).toContain('2.85 m')
})

test('skylights and solar panels warn when they stick out over the ridge or roof edge (#12)', () => {
  const blank = blankHouse('Test', { floor: 'Ground', room: 'Room' }) // gable roof, ridge at y = 4
  expect(
    applyOps(blank, [{ op: 'add', to: 'roof', item: { id: 's1', type: 'skylight', at: [3, 4] } }]).warnings.join(),
  ).toContain('ridge')
  expect(
    applyOps(blank, [{ op: 'add', to: 'roof', item: { id: 's2', type: 'solar', at: [8, 3.4] } }]).warnings.join(),
  ).toContain('ridge')
  expect(
    applyOps(blank, [
      { op: 'add', to: 'roof', item: { id: 's3', type: 'solar', at: [0.2, 0.2], size: [6, 4] } },
    ]).warnings.join(),
  ).toContain('edge')
  // A skylight fully on one slope and a chimney on the ridge do not warn.
  expect(
    applyOps(blank, [{ op: 'add', to: 'roof', item: { id: 's4', type: 'skylight', at: [3, 2] } }]).warnings,
  ).toEqual([])
  expect(
    applyOps(blank, [{ op: 'add', to: 'roof', item: { id: 'c1', type: 'chimney', at: [3, 4] } }]).warnings,
  ).toEqual([])
})

test('no-op fields (ridge on non-gable roof, fall on non-shed roof, surface on custom piece) are refused (#14)', () => {
  const blank = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const hip = applyOps(blank, [{ op: 'set', id: 'roof', type: 'hip' }]).house
  expect(hip.roofs[0]).not.toHaveProperty('ridge')
  expect(() => applyOps(hip, [{ op: 'set', id: 'roof', ridge: 'y' }])).toThrow(EditError)
  expect(() => applyOps(hip, [{ op: 'set', id: 'roof', fall: 'north' }])).toThrow(EditError)

  const parts = [{ shape: 'box', size: [0.4, 0.4, 0.4], surface: 'wood' }]
  const withBox = applyOps(blank, [
    { op: 'add', to: 'objects', item: { type: 'custom', id: 'box', room: 'room-1', parts } },
  ]).house
  expect(() => applyOps(withBox, [{ op: 'set', id: 'box', surface: '#ff0000' }])).toThrow(/parts/)
  expect(() => applyOps(withBox, [{ op: 'set', id: 'box', accent: '#00ff00' }])).toThrow(/parts/)

  // A piece that was kept with such a field can still be used, only not recolored that way.
  const kept = { type: 'custom', surface: '#ff0000', parts: parts as Part[] }
  const own = () => kept
  const add = { op: 'add', to: 'objects' }
  expect(applyOps(blank, [{ ...add, item: { ...own(), room: 'room-1' } }]).house.objects).toHaveLength(1)
  expect(applyOps(blank, [{ ...add, item: { type: 'mine', room: 'room-1' } }], own).house.objects).toHaveLength(1)
  expect(() => applyOps(blank, [{ ...add, item: { type: 'mine', room: 'room-1', surface: 'oak' } }], own)).toThrow(
    /parts/,
  )
})

test('a new wall, a lower roof or new stairs are told by what they spoil, and only by that', () => {
  const start = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const told = (from: House, ...ops: object[]) => applyOps(from, ops).warnings
  const wall = { op: 'add', to: 'ground', item: { kind: 'wall', id: 'new', from: [2.5, 0], to: [2.5, 8] } }
  const cut = applyOps(start, [wall])
  expect(cut.warnings.map((text) => text.split(':')[0])).toEqual([
    'window-1 meets the wall new',
    'window-5 meets the wall new',
  ])
  // Once is enough, also when the numbers of an old one are rounded another way.
  expect(told(cut.house, { op: 'set', id: 'g-west', surface: '#fff' })).toEqual([])
  expect(told(cut.house, { op: 'set', id: 'new', to: [2.5, 7.9] })).toEqual([])
  const low = applyOps(start, [{ op: 'set', id: 'roof', eaves: 1.876 }])
  expect(low.warnings).toHaveLength(5)
  expect(low.warnings.join()).toContain('front-door reaches 2.1 m, but the roof slope leaves only')
  for (let i = 1; i < 40; i++) {
    const raised = applyOps(low.house, [{ op: 'set', id: 'ground', elevation: 0.15 + i * 0.0123 }])
    expect(raised.warnings).toEqual([])
  }
  expect(told(low.house, { op: 'set', id: 'roof', eaves: 1.5 })).toHaveLength(5)

  const light = { id: 'light', type: 'skylight', position: [5, 2.5], size: [0.8, 1.6] }
  const lit = applyOps(start, [{ op: 'add', to: 'roof', item: light }]).house
  expect(told(lit, { op: 'set', id: 'roof', rect: [-0.15, -0.15, 10.15, 6] }).join()).toContain('light sticks out over')

  const two = applyOps(start, [
    { op: 'add', to: 'floors', item: { id: 'upper', height: 2.4 } },
    { op: 'add', to: 'upper', item: { kind: 'room', id: 'bedroom', rect: [0, 0, 10, 8] } },
    { op: 'set', id: 'roof', eaves: 5.5 },
    { op: 'add', to: 'objects', item: { id: 'bed', type: 'bed', floor: 'upper', position: [5, 4] } },
  ]).house
  const stairs = applyOps(two, [
    { op: 'add', to: 'objects', item: { id: 'stairs', type: 'stairs', floor: 'ground', position: [5, 4] } },
  ])
  expect(stairs.warnings).toEqual(['bed stands over the opening the stairs come up through: move it off there'])
  expect(told(stairs.house, { op: 'set', id: 'stairs', surface: 'wood' })).toEqual([])
  // Of a pair the changed one is told, once.
  const both = [
    { op: 'add', to: 'objects', item: { id: 'desk', type: 'desk', floor: 'upper', position: [5, 4] } },
    { op: 'set', id: 'ground', name: 'Downstairs' },
  ]
  expect(told(two, ...both)).toEqual(['desk overlaps bed: move one of them'])
})

const box = (w: number, s: number, e: number, n: number): P2[] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
]
const cellar = [
  { op: 'add', to: 'floors', item: { id: 'cellar', height: 2.2, elevation: -2.3 } },
  { op: 'add', to: 'cellar', item: { kind: 'room', id: 'c-room', outline: box(0, 0, 10, 8) } },
  { op: 'add', to: 'cellar', item: { type: 'stairs', id: 'c-stairs', position: [1.5, 5.5], rotation: 0 } },
]

test('a cellar goes below the house, and every floor stays as high as it was', () => {
  const heights = (h: House) => Object.fromEntries(h.floors.map((f) => [f.id, floorElevation(h, f.id)]))
  const deep = applyOps(house, cellar)
  expect(deep.warnings).toEqual([])
  expect(deep.house.floors.map((f) => f.id)).toEqual(['cellar', 'ground', 'upper'])
  expect(heights(deep.house)).toEqual({ ...heights(house), cellar: -2.3 })
  // Its stairs lead up through the ground floor.
  expect(objectSize(deep.house.objects.find((o) => o.id === 'c-stairs')!)[2]).toBeCloseTo(2.45, 2)
  expect(stairOpenings(deep.house, 1)).toHaveLength(1)
  // The roof still counts as what is over the upper floor.
  const window = { op: 'add', to: 'u-south', item: { type: 'window', id: 'new' } }
  expect(applyOps(deep.house, [window]).warnings.join()).toContain('roof slope leaves only')

  const higher = applyOps(deep.house, [{ op: 'set', id: 'cellar', height: 2.4 }]).house
  expect(heights(higher)).toEqual(heights(deep.house))

  // Without an elevation it goes on top; one that is moved below others, too, comes before them.
  const high = applyOps(house, [{ op: 'add', to: 'floors', item: { id: 'attic' } }]).house
  expect(high.floors.map((f) => f.id)).toEqual(['ground', 'upper', 'attic'])
  const moved = applyOps(high, [{ op: 'set', id: 'attic', elevation: -2.7 }]).house
  expect(moved.floors.map((f) => f.id)).toEqual(['attic', 'ground', 'upper'])
  expect(heights(moved)).toEqual({ ...heights(house), attic: -2.7 })
})

test('a storey between two others that cuts off the walls below it is told', () => {
  const between = applyOps(house, [{ op: 'add', to: 'floors', item: { id: 'half', height: 1, elevation: 1.5 } }])
  expect(between.house.floors.map((f) => f.id)).toEqual(['ground', 'half', 'upper'])
  expect(floorElevation(between.house, 'upper')).toBeCloseTo(3)
  expect(between.warnings.join()).toContain('"half" begins 1.35 m above it')
})

test('without the upper floor the roof lies on the ground floor, and stairs that lead nowhere are told', () => {
  const eaves = (h: House) => Object.fromEntries(h.roofs.map((r) => [r.id, r.eaves]))
  const low = applyOps(house, [{ op: 'remove', id: 'upper' }])
  // The walls below end at 2.75 m; the garage keeps its roof.
  expect(eaves(low.house)).toEqual({ 'main-roof': 2.75, 'garage-roof': 2.75 })
  expect(low.changed).toEqual(['upper', 'main-roof'])
  expect(low.warnings.join()).toContain('stairs leads nowhere')
  const both = applyOps(house, [
    { op: 'remove', id: 'upper' },
    { op: 'remove', id: 'stairs' },
  ])
  expect(both.warnings).toEqual([])
  // Another one in its place: they lead there.
  const other = applyOps(house, [
    { op: 'remove', id: 'upper' },
    { op: 'add', to: 'floors', item: { id: 'new' } },
    { op: 'set', id: 'main-roof', eaves: 4.4 },
  ])
  expect(other.warnings).toEqual([])
  expect(eaves(other.house)).toEqual(eaves(house))

  // From the middle: the roof goes along with the floor that comes down.
  const three = applyOps(house, [
    { op: 'add', to: 'floors', item: { id: 'attic', height: 2 } },
    { op: 'set', id: 'main-roof', eaves: 6.5 },
  ]).house
  const two = applyOps(three, [{ op: 'remove', id: 'upper' }]).house
  expect(two.roofs[0]!.eaves - floorElevation(two, 'attic')).toBeCloseTo(6.5 - floorElevation(three, 'attic'))
  // A cellar carries no roof.
  const deep = applyOps(house, cellar).house
  expect(eaves(applyOps(deep, [{ op: 'remove', id: 'cellar' }]).house)).toEqual(eaves(house))
})
