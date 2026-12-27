import { expect, test } from 'bun:test'
import { GERMAN } from '../src/de'
import * as THREE from 'three'
import { systemPrompt } from '../src/agent/prompt'
import { describeHouse } from '../src/agent/text'
import { MaterialLibrary } from '../src/build/materials'
import { buildStructure } from '../src/build/structure'
import { ATTIC, blankFlat } from '../src/house/blank'
import { buildingTop } from '../src/house/building'
import { applyOps } from '../src/house/edit'
import { names } from '../src/house/names'
import { slide } from '../src/house/place'
import { floorElevation } from '../src/house/plan'
import type { House, P2 } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'
import { startAt, step, type Walker } from '../src/house/walk'

const words = { floor: 'Wohnung', room: 'Zimmer', stairwell: 'Treppenhaus', balcony: 'Balkon' }
const flat = (where: number | typeof ATTIC) => blankFlat('Wohnung', where, words)
const go = (house: House, from: Walker, [x, y]: P2) => {
  let walker = from
  for (let i = 0; i < 400; i++) {
    const [dx, dy] = [x - walker.position[0], y - walker.position[1]]
    const far = Math.hypot(dx, dy)
    if (far < 0.05) break
    walker = step(house, walker, [(dx / far) * Math.min(far, 0.05), (dy / far) * Math.min(far, 0.05)])
  }
  return walker
}
const hits = (house: House, view: string, from: THREE.Vector3, to: THREE.Vector3) => {
  const group = buildStructure(house, view, new MaterialLibrary(house))
  group.updateMatrixWorld(true)
  const way = to.clone().sub(from)
  return new THREE.Raycaster(from, way.clone().normalize(), 0, way.length()).intersectObject(group, true)
}
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y)

for (const where of [0, 1, 2, 5, ATTIC] as const) {
  test(`a flat on storey ${where} is a valid house with a building around it`, () => {
    const house = flat(where)
    expect(validateHouse(house)).toEqual([])
    const base = floorElevation(house, 'flat')
    expect(base).toBeCloseTo(0.15 + house.building!.storey * 2.75)
    expect(buildingTop(house)).toBeGreaterThan(base + 2.5)
    // A ceiling (or the roof) over it, nothing over it when it is looked into from above.
    expect(hits(house, 'outside', at(4, 4, base + 1.5), at(4, 4, base + 8)).length).toBeGreaterThan(0)
    expect(hits(house, 'flat', at(4, 4, base + 1.5), at(4, 4, base + 8))).toEqual([])
    // The neighbours are beside it, and can't be picked.
    const [wall] = hits(house, 'outside', at(16, -5, base + 0.4), at(16, 4, base + 0.4))
    expect(wall!.object.parent!.userData).toEqual({ id: 'building', kind: 'ground' })
    // A walk begins inside, at the door, looking into the flat.
    const start = startAt(house, 'flat')
    expect(start).toMatchObject({ floor: 'flat' })
    expect(start.position[0]).toBeGreaterThan(7)
    expect(start.position[0]).toBeLessThan(9)
    expect(start.facing[0]).toBeLessThan(start.position[0])
    const stairs = go(house, go(house, start, [9, 5.2]), [10.4, 5.2])
    expect(stairs.position[0]).toBeCloseTo(10.4, 1)
    expect(go(house, stairs, [15, 5.2]).position[0]).toBeLessThan(11.8)
    // From the street nobody walks through the walls.
    const street = startAt(house, undefined)
    expect(street.floor).toBeUndefined()
    expect(go(house, street, [15, 4]).position[1]).toBeLessThan(-0.2)
  })
}

test('another storey or a cellar below a flat leaves the building as high as it is', () => {
  const house = flat(2)
  const below = (item: object) => applyOps(house, [{ op: 'add', to: 'floors', item: { id: 'low', ...item } }]).house
  const storey = below({ height: 2.5, elevation: floorElevation(house, 'flat') - 2.75 })
  const cellar = below({ height: 2.2, elevation: -2.3 })
  expect([storey.building!.storey, cellar.building!.storey]).toEqual([1, 2])
  for (const one of [storey, cellar]) {
    expect(one.floors.map((f) => f.id)).toEqual(['low', 'flat'])
    expect(floorElevation(one, 'flat')).toBeCloseTo(floorElevation(house, 'flat'))
    expect(buildingTop(one)).toBeCloseTo(buildingTop(house))
  }
  // Without it the flat is on the storey it was on; the upper floor of a flat that has two comes down instead.
  for (const one of [storey, cellar]) {
    const back = applyOps(one, [{ op: 'remove', id: 'low' }]).house
    expect(back.building).toEqual(house.building!)
    expect(buildingTop(back)).toBeCloseTo(buildingTop(house))
  }
  // The same with a cellar under both, whichever was there first.
  const items = [
    { id: 'low', height: 2.5, elevation: floorElevation(house, 'flat') - 2.75 },
    { id: 'cellar', height: 2.2, elevation: -2.3 },
  ]
  for (const order of [items, items.toReversed()]) {
    const both = applyOps(
      house,
      order.map((item) => ({ op: 'add', to: 'floors', item })),
    ).house
    expect(both.building!.storey).toBe(1)
    const back = applyOps(both, [{ op: 'remove', id: 'low' }]).house
    expect(back.building!.storey).toBe(2)
    expect(buildingTop(back)).toBeCloseTo(buildingTop(house))
  }
  const two = applyOps(house, [{ op: 'add', to: 'floors', item: { id: 'high', height: 2.5 } }]).house
  expect(applyOps(two, [{ op: 'remove', id: 'flat' }]).house.building!.storey).toBe(2)
  // The storeys between the cellar and the flat are there, only not over a cellar one looks into.
  const [front] = hits(cellar, 'outside', at(4, -5, 3), at(4, 4, 3))
  expect(front!.object.parent!.userData.id).toBe('building')
  expect(hits(cellar, 'low', at(4, 4, -1), at(4, 4, 8))).toEqual([])
})

test('the balcony: one gets onto it, not off it, and garden furniture stands there well', () => {
  const house = flat(2)
  const out = go(house, go(house, { position: [3, 2], floor: 'flat', height: 5.65 }, [3, 0.2]), [3, -1])
  expect(out).toMatchObject({ floor: 'flat', height: 5.65 })
  expect(out.position[1]).toBeCloseTo(-1, 1)
  const edge = go(house, out, [3, -6])
  expect(edge).toMatchObject({ floor: 'flat' })
  expect(edge.position[1]).toBeGreaterThan(-1.75)
  const { house: next, warnings } = applyOps(house, [
    { op: 'add', to: 'objects', item: { type: 'bench', place: { room: 'balcony' } } },
    { op: 'add', to: 'objects', item: { type: 'plant', floor: 'flat', position: [1.5, -1.2] } },
  ])
  expect(warnings).toEqual([])
  expect(next.objects.map((o) => o.floor)).toEqual(['flat', 'flat'])
  // A railing in front, none at the wall; the wall there is the outside of the house.
  const base = floorElevation(house, 'flat')
  expect(hits(house, 'outside', at(3.03, -3, base + 1), at(3.03, -1, base + 1))[0]!.object.parent!.userData.id).toBe(
    'balcony',
  )
  expect(hits(house, 'outside', at(1.5, -1, base + 1), at(1.5, 1, base + 1))[0]!.object.parent!.userData.id).toBe(
    'south',
  )
  expect(names(house, GERMAN).get('balcony-door')).toStartWith('Balkontür')
  expect(names(house, GERMAN).get('front-door')).toStartWith('Wohnungstür')
  expect(describeHouse(house)).toContain('a flat on storey 2 (0 = ground floor) of a building with 4 storeys')
  expect(describeHouse(house)).toContain('open: a balcony')
})

test('the garden goes on under the balcony of a flat upstairs', () => {
  const bush = (position: P2) => ({ op: 'add', to: 'objects', item: { id: 'bush', type: 'bush', position } })
  const { house, warnings } = applyOps(flat(2), [bush([3, -1])])
  expect(warnings).toEqual([])
  expect(applyOps(flat(2), [bush([3, 4])]).warnings.join()).toContain('counts as outside but stands in Zimmer')
  // On the ground floor it is in front of the door.
  expect(applyOps(flat(0), [bush([3, -0.7])]).warnings.join()).toContain('blocks the glass door balcony-door')
  const [there] = house.objects
  expect(slide(house, { ...there!, position: [3, -4] }, [3, -1])?.position).toEqual([3, -1])
  expect(slide(house, there!, [3, 4])?.position).not.toEqual([3, 4])
})

test('a house becomes a flat and a house again; what does not fit is said', () => {
  const house = flat(1)
  const set = (building: unknown) => applyOps(house, [{ op: 'set', id: 'house', item: { building } }]).house
  expect(floorElevation(set({ storey: 4, storeys: 6 }), 'flat')).toBeCloseTo(11.15)
  expect(set(null).building).toBeUndefined()
  expect(() => set({ storey: 4, storeys: 3 })).toThrow('too few')
  expect(() => set({ floor: 4 })).toThrow('storey')
})

test('a walk begins in a small hall, not in the larger stairwell, and looks at its doors', () => {
  const house = flat(3)
  const [floor] = house.floors
  const rooms = [
    {
      ...floor!.rooms[0]!,
      outline: [
        [0, 0],
        [7.4, 0],
        [7.4, 8],
        [0, 8],
      ] as P2[],
    },
    {
      ...floor!.rooms[0]!,
      id: 'hall',
      outline: [
        [7.4, 0],
        [9, 0],
        [9, 8],
        [7.4, 8],
      ] as P2[],
    },
    ...floor!.rooms.slice(1),
  ]
  const door = (id: string, y: number) => ({ id, type: 'door' as const, at: y, width: 0.9, height: 2, sill: 0 })
  const between = {
    ...floor!.walls.find((w) => w.id === 'stairwell-east')!,
    id: 'between',
    from: [7.4, 0] as P2,
    to: [7.4, 8] as P2,
  }
  const walls = [...floor!.walls, { ...between, openings: [door('a', 2), door('b', 6)] }]
  const start = startAt({ ...house, floors: [{ ...floor!, rooms, walls }] }, 'flat')
  expect(start.position[0]).toBeGreaterThan(7.4)
  expect(start.position[0]).toBeLessThan(9)
  // One of the two other doors is ahead.
  const ahead = [start.facing[0] - start.position[0], start.facing[1] - start.position[1]]
  const seen = [2, 6].map((y) => {
    const way = [7.4 - start.position[0], y - start.position[1]]
    return (way[0]! * ahead[0]! + way[1]! * ahead[1]!) / Math.hypot(...way) / Math.hypot(...ahead)
  })
  expect(Math.max(...seen)).toBeGreaterThan(0.75)
})

test('a flat that was cleared to draw it anew can still be described', () => {
  const start = flat(2)
  const { rect: _, ...building } = start.building!
  const { house } = applyOps({ ...start, building }, [
    ...start.floors[0]!.walls.map(({ id }) => ({ op: 'remove', id })),
  ])
  expect(validateHouse(house)).toEqual([])
  expect(systemPrompt(house)).toContain('a flat on storey 2 (0 = ground floor) of a building with 4 storeys. The rest')
  expect(describeHouse({ ...start, building })).toContain('4 storeys, outer faces x ')
})
