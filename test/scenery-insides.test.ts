import { describe, expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { type Change, checkHouse, type Floor, type House, type P2, type Room } from '../src/index'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary } from '../src/build/index'
import { openingRooms, roomArea } from '../src/house/place'
import { area, groundFloor, pointInPolygon } from '../src/house/plan'
import { isStairs, wayUp } from '../src/house/stairs'
import { Ways } from '../src/house/ways'
import {
  checkScenery,
  freezeScenery,
  growInsides,
  type InsideOptions,
  growScenery,
  type Grown,
  type GrownHouse,
  type Scenery,
} from '../src/scenery/index'
import { withInside } from '../src/scenery/insides/index'
import { atOnce } from '../src/steps'
import { HOMES } from './homes'

const place = (more: Partial<Scenery> = {}): Scenery => ({
  seed: 3,
  style: 'fachwerk',
  ground: { size: 160 },
  village: { houses: 3 },
  trees: 0,
  ...more,
})
async function grow(scenery: Scenery): Promise<Grown> {
  const { grown, problems, style } = await growScenery(scenery)
  expect([...problems, ...style]).toEqual([])
  return grown!
}
const at = ({ houses }: Grown, id = 'square-3'): GrownHouse => houses.find((one) => one.id === id)!
const thing = (house: House, id: string) => house.objects.find((one) => one.id === id)
const texts = (all: { message: string }[]) => all.map(({ message }) => message)

/** All one sees of it from the street. */
const outsideOf = ({ house, ...rest }: GrownHouse) => ({
  ...rest,
  ...house,
  objects: house.objects.filter(({ floor }) => floor === undefined),
  floors: house.floors.map(({ walls, rooms, ...floor }) => ({
    ...floor,
    walls: walls.filter(({ exterior }) => exterior),
    terraces: rooms.filter(({ open }) => open),
  })),
})

const roomAt = ({ rooms }: Floor, point: P2): Room | undefined =>
  rooms.find(({ outline, open }) => !open && pointInPolygon(point, outline))

/** The rooms one gets to from the doors to the street, by doors and stairs. */
function reachedIn(house: House): Set<Room> {
  const ways: [Room, Room][] = []
  const reached = new Set<Room>()
  for (const [i, floor] of house.floors.entries()) {
    for (const wall of floor.walls)
      for (const opening of wall.openings) {
        if (opening.type === 'window') continue
        const [a, b] = openingRooms(floor, wall, opening)
        if (a && b) ways.push([a, b])
        else if (wall.exterior && floor === groundFloor(house)) reached.add((a ?? b)!)
      }
    for (const stairs of house.objects.filter((one) => one.floor === floor.id && isStairs(one.type))) {
      const line = wayUp(stairs)
      const [from, to] = [roomAt(floor, line[0]!), roomAt(house.floors[i + 1]!, line.at(-1)!)]
      if (from && to) ways.push([from, to])
    }
  }
  for (let size = -1; size !== reached.size;) {
    size = reached.size
    for (const [a, b] of ways) if (reached.has(a) || reached.has(b)) reached.add(a).add(b)
  }
  return reached
}

/** What of its inside is not as it should be. */
function wrongInside(house: House): string[] {
  const reached = reachedIn(house)
  return house.floors.flatMap((floor, i) => {
    // A tower or a dormer may have no stairs.
    const shut = floor.rooms.filter((room) => {
      return !room.open && !reached.has(room) && (i === 0 || roomArea(house, floor, room) > 14)
    })
    const stairs = house.objects.filter((one) => {
      return isStairs(one.type) && [floor.id, house.floors[i - 1]?.id].includes(one.floor)
    })
    const before = stairs.filter((one) => {
      const room = roomAt(floor, one.position)
      return !room || !new Ways(floor, room).leaves([], one)
    })
    return [
      ...shut.map(({ id }) => `nobody gets to ${id} on ${floor.id}`),
      ...before.map(({ id }) => `${id} is in the way on ${floor.id}`),
    ]
  })
}
const trianglesIn = (group: THREE.Object3D) => {
  let count = 0
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) count += (node.geometry.index ?? node.geometry.attributes.position).count / 3
  })
  return count
}
const faultsOf = (house: House) => texts(checkHouse(house)).filter((message) => !message.startsWith('note:'))

describe.each(HOMES)('the houses of %s', (style) => {
  test.each([1, 4])('outside they stay as they are, and inside one gets everywhere (seed %i)', async (seed) => {
    const grown = await grow(place({ style, seed }))
    for (const one of grown.houses) {
      const house = atOnce(withInside(one.house, `${seed}`))
      expect(outsideOf({ ...one, house })).toEqual(outsideOf(one))
      expect([one.id, wrongInside(house)]).toEqual([one.id, []])
      const before = faultsOf(one.house)
      expect([one.id, faultsOf(house).filter((message) => !before.includes(message))]).toEqual([one.id, []])
      const rooms = house.floors.flatMap(({ rooms }) => rooms.map(({ from }) => from))
      expect(rooms).toEqual(expect.arrayContaining(['living', 'kitchen', 'bedroom']))
    }
  })

  test('are furnished, and that is all plain data', async () => {
    const scenery = place({ style })
    const before = await grow(scenery)
    const kept = structuredClone(before)
    const { grown, problems, style: told } = await growInsides(scenery, before, { ids: ['square-3'] })
    expect([problems, told]).toEqual([[], []])
    expect(before).toEqual(kept)
    const [one, was] = [at(grown), at(before)]
    expect(outsideOf(one)).toEqual(outsideOf(was))
    expect(grown.houses.filter(({ id }) => id !== 'square-3')).toEqual(
      before.houses.filter(({ id }) => id !== 'square-3'),
    )
    const { house } = one
    for (const id of ['living.sofa', 'kitchen.stove', 'bedroom.bed']) expect(thing(house, id)?.floor).toBeString()
    expect(house.objects.filter(({ from }) => from !== undefined)).toEqual([])
    expect(house.floors.flatMap(({ rooms }) => rooms.filter(({ from }) => from !== undefined))).toEqual([])
    const known = faultsOf(was.house)
    expect(faultsOf(house).filter((message) => !known.includes(message))).toEqual([])
    expect(JSON.parse(JSON.stringify(house))).toEqual(house)
  }, 30_000)
})

test('a tent has the one room its style gives it, and nothing else', async () => {
  const scenery = place({ style: 'tents' })
  const before = await grow(scenery)
  const { grown, problems, style: told } = await growInsides(scenery, before)
  expect([problems, told]).toEqual([[], []])
  expect(grown.houses.map(({ house }) => house.floors)).toEqual(before.houses.map(({ house }) => house.floors))
  expect(grown.houses.flatMap(({ house }) => house.floors.flatMap(({ rooms }) => rooms))).toHaveLength(3)
})

test('round houses have a room for each storey, and one can live in it', async () => {
  const scenery = place({ style: 'toadstool', options: { storeys: 'two', houses: 'toadstools' } })
  const before = await grow(scenery)
  const { grown, problems, style: told } = await growInsides(scenery, before)
  expect([problems, told]).toEqual([[], []])
  for (const [i, one] of grown.houses.entries()) {
    const { house } = one
    expect(outsideOf(one)).toEqual(outsideOf(before.houses[i]!))
    expect([one.id, wrongInside(house)]).toEqual([one.id, []])
    expect(house.floors.map(({ rooms }) => rooms.map(({ id }) => id))).toEqual([['living'], ['bedroom']])
    for (const id of ['living.sofa', 'bedroom.bed'])
      expect([one.id, thing(house, id)?.floor]).toEqual([one.id, expect.any(String)])
  }
}, 30_000)

test('a festival stays what it is inside, also its bar', async () => {
  const scenery = place({
    style: 'festival',
    options: { houses: 'bar' },
    changes: { 'square-1': { options: { houses: 'tents' } } },
  })
  const before = await grow(scenery)
  const { grown, problems, style: told } = await growInsides(scenery, before)
  expect([problems, told]).toEqual([[], []])
  const rooms = ({ houses }: Grown) => houses.map(({ house }) => house.floors.map((floor) => floor.rooms.length))
  expect(rooms(grown)).toEqual(rooms(before))
})

/** A storey with walls around these rooms, inside where two of them meet. */
function storey(id: string, elevation: number, rooms: Record<string, P2[]>, ...doors: P2[]): Floor {
  const walls = new Map<string, Floor['walls'][number]>()
  for (const outline of Object.values(rooms))
    for (const [i, from] of outline.entries()) {
      const to = outline[(i + 1) % outline.length]!
      const back = walls.get(JSON.stringify([to, from]))
      if (back) back.exterior = false
      else
        walls.set(JSON.stringify([from, to]), {
          ...{ id: `${id}-wall-${walls.size}`, from, to, thickness: 0.2, exterior: true },
          openings: doors
            .filter(([x, y]) => y === from[1] && y === to[1] && from[0] < x && to[0] > x)
            .map(([x]) => ({ id: `front-${x}`, type: 'door', at: x - from[0], width: 1, height: 2.1, sill: 0 })),
        })
    }
  return {
    ...{ id, name: id, elevation, height: 2.6 },
    walls: [...walls.values()],
    rooms: Object.entries(rooms).map(([name, outline]) => ({ id: name, name, outline, floor: '#a86', walls: '#eee' })),
  }
}
const box = (w: number, s: number, e: number, n: number): P2[] => [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore

describe('houses no style of ours makes', () => {
  const scene: House['scene'] = {
    ...{ time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-10, -10, 30, 20], zones: [] },
  }
  const inside = (...floors: Floor[]) => {
    const given: House = { version: 1, name: 'Odd', scene, materials: {}, floors, roofs: [], objects: [] }
    expect(checkHouse(given).filter(({ severity }) => severity === 'error')).toEqual([])
    const house = atOnce(withInside(given, 'a'))
    expect(wrongInside(house)).toEqual([])
    return house
  }
  const sizes = (floor: Floor) => floor.rooms.reduce((sum, { outline }) => sum + Math.abs(area(outline)), 0)

  test('a room with bays or around a corner loses none of them', () => {
    const corner: P2[] = [[0, 0], [10, 0], [10, 6], [6, 6], [6, 9], [0, 9]] // prettier-ignore
    // The corners of the bay in the south lie within the one in the north.
    const bays: P2[] = [
      [0, 0], [4, 0], [4, -1], [6, -1], [6, 0], [10, 0], [10, 6], [8, 6], [8, 7.5], [2, 7.5], [2, 6], [0, 6],
    ] // prettier-ignore
    for (const [outline, size] of [
      [corner, 78],
      [bays, 71],
    ] as const) {
      const { floors } = inside(storey('ground', 0, { main: outline }, [2, 0]))
      expect(floors[0]!.rooms.length).toBeGreaterThan(1)
      expect(sizes(floors[0]!)).toBeCloseTo(size, 1)
    }
  })

  test('rooms beside the one with the stairs have doors upstairs, too, and one over two houses is divided once', () => {
    const both = { main: box(0, 0, 10, 7), wing: box(10, 0, 14, 7) }
    const upstairs = { over: box(0, 0, 10, 7), beside: box(10, 0, 14, 7) }
    const wide = inside(storey('ground', 0, both, [2, 0]), storey('upper', 2.8, upstairs))
    expect(sizes(wide.floors[1]!)).toBeCloseTo(98, 1)
    expect(wide.floors[1]!.rooms.every(({ from, id }) => from ?? /^(landing|storeroom)/.test(id))).toBeTrue()

    const apart = { left: box(0, 0, 8, 7), right: box(11, 0, 19, 7) }
    const passage = inside(
      storey('ground', 0, apart, [2, 0], [13, 0]),
      storey('upper', 2.8, { over: box(0, 0, 19, 7) }),
    )
    expect(passage.objects.filter(({ type }) => isStairs(type))).toHaveLength(1)
    expect(sizes(passage.floors[1]!)).toBeCloseTo(133, 1)
  })

  test('behind a small room with the front door the large ones are what they always are', () => {
    const rooms = { porch: box(0, 0, 3, 2), one: box(0, 2, 5, 8), other: box(5, 2, 9, 8) }
    // The wall between the porch and the room behind it is one of its own.
    rooms.one.splice(1, 0, [3, 2])
    const { floors } = inside(storey('ground', 0, rooms, [1.5, 0]))
    const of = (at: P2) => roomAt(floors[0]!, at)!.id
    expect([of([1.5, 1]), of([1, 7]), of([8, 7])]).toEqual(['hall', 'living', 'bedroom'])
  })
})

describe('the inside of a house', () => {
  const scenery = place()
  const insideOf = async (file: Scenery, more: InsideOptions = {}) => {
    const { grown, problems, style } = await growInsides(file, (await growScenery(file)).grown!, {
      ids: ['square-3'],
      ...more,
    })
    return { house: at(grown).house, all: grown, told: texts(problems), problems, style }
  }
  const usual = insideOf(scenery)

  test('is the same each time, and another household with another seed or on another plot', async () => {
    const { house } = await usual
    expect((await insideOf(scenery)).house).toEqual(house)
    const frozen = freezeScenery(scenery, await grow(scenery))
    // Of the same walls, so that only the household can differ.
    const other = await insideOf({ ...frozen, seed: 4 }, { ids: ['square-3'] })
    expect(outsideOf(at(other.all)).floors).toEqual(outsideOf(at((await usual).all)).floors)
    expect(other.house.objects).not.toEqual(house.objects)
  }, 30_000)

  test('has the look of the place', async () => {
    const folder = resolve(import.meta.dir, '../examples/gnome')
    const read = (name: string) => readFile(resolve(folder, name), 'utf8')
    const { house, told, style } = await insideOf({ ...scenery, look: 'gnome.look.json' }, { read })
    expect([told, style]).toEqual([[], []])
    const { house: plain } = await usual
    // The same rooms, and a bed of leaves in the bedroom.
    expect(house.floors.map(({ walls }) => walls)).toEqual(plain.floors.map(({ walls }) => walls))
    expect(thing(house, 'bedroom.bed')!.parts).not.toEqual(thing(plain, 'bedroom.bed')!.parts)
    expect(house.look).toBeUndefined()
    // A file nobody can read is told.
    const lost = await insideOf({ ...scenery, look: { kinds: { bed: 'none.prop.ts' } } })
    expect(texts(lost.style).join()).toContain('none.prop.ts')
  }, 30_000)

  test('takes changes by hand, each by its id, and nothing else is new', async () => {
    const changes = {
      'living.sofa': { options: { fabric: '#112233' } },
      'living.coffeetable': 'none',
      'kitchen-door': { width: 0.96 },
      'bedroom.throne': 'none',
      cellar: { name: 'Cellar' },
    } as const
    const file = { ...scenery, changes: { 'square-3': { changes } } }
    expect(checkScenery(file)).toEqual([])
    const outer = await growScenery(file)
    // From outside all that is unknown is what is nowhere in the house.
    expect(texts(outer.problems)).toEqual([expect.stringMatching(/^changes "square-3", "cellar": there is none/)])
    expect(at(outer.grown!)).toEqual(at(await grow(scenery)))

    const { house, told, problems } = await insideOf(file)
    expect(told).toEqual([expect.stringMatching(/^changes "square-3", "bedroom\.throne": there is none/)])
    expect(problems[0]!.path).toEqual(['changes', 'square-3', 'changes', 'bedroom.throne'])
    const { house: plain } = await usual
    expect(JSON.stringify(thing(house, 'living.sofa'))).toContain('#112233')
    expect(thing(house, 'living.coffeetable')).toBeUndefined()
    const door = ({ floors }: House) =>
      floors.flatMap(({ walls }) => walls.flatMap(({ openings }) => openings)).find(({ id }) => id === 'kitchen-door')
    expect([door(plain)!.width, door(house)!.width]).toEqual([0.86, 0.96])
    const others = ({ objects }: House) => objects.filter(({ id }) => /^(study|bath|bedroom)\b/.test(id))
    expect(others(house)).toEqual(others(plain))
  }, 30_000)

  test('a room may be another one, and what it can not be is told', async () => {
    const change = async (living: Change) => insideOf({ ...scenery, changes: { 'square-3': { changes: { living } } } })
    const study = await change({ from: 'study', name: 'Workshop' })
    expect([study.told, !!thing(study.house, 'living.desk')]).toEqual([[], true])
    const wrong = await change({ options: { seats: 99 } })
    expect(wrong.told).toEqual([expect.stringMatching(/^changes "square-3", "living": .*99/)])
    // Both are as they were without that.
    const { house: plain } = await usual
    expect(wrong.house).toEqual(plain)
    const sofa = { 'living.sofa': { options: { width: 99 } }, 'hall.sofa': 'none' } as const
    const odd = { ...scenery, changes: { 'square-3': { changes: sofa } } }
    // Nothing furnishes a hall: that is told from outside already.
    expect(texts((await growScenery(odd)).problems)).toEqual([expect.stringMatching(/"hall\.sofa": there is none/)])
    const wide = await insideOf(odd)
    expect(wide.told).toEqual([expect.stringMatching(/living\.sofa.* 99/)])
    expect(wide.house).toEqual(plain)
    // A file that has none of the options of the first one.
    const own = `export default () => ({ things: [thing('desk', { from: 'desk', place: { center: true } })] })`
    const file = { ...scenery, changes: { 'square-3': { changes: { living: { from: 'own.room.ts' } } } } }
    const other = await insideOf(file, { read: (name: string) => (name === 'own.room.ts' ? own : undefined) })
    expect([other.told, !!thing(other.house, 'living.desk')]).toEqual([[], true])
  }, 30_000)

  test('stays with a house that is frozen, and what is for one that is not there yet stays, too', async () => {
    const file: Scenery = { ...scenery, changes: { 'square-3': { changes: { 'living.sofa': 'none' } } } }
    const { house, all } = await insideOf(file)
    const frozen = freezeScenery(file, all, ['square-3'])
    expect(checkScenery(frozen)).toEqual([])
    const again = await grow(frozen)
    expect(at(again).house).toEqual(house)
    // Going in twice does nothing the second time, whichever file it is.
    for (const [one, from] of [
      [frozen, again],
      [file, all],
    ] as const) {
      const { grown, problems } = await growInsides(one, from, { ids: ['square-3'] })
      expect([at(grown).house, problems]).toEqual([house, []])
    }

    const outer = freezeScenery(file, await grow(file), ['square-3'])
    expect(outer.changes!['square-3']).toMatchObject({ changes: { 'living.sofa': 'none' } })
    expect(thing((await insideOf(outer)).house, 'living.sofa')).toBeUndefined()
  }, 30_000)

  test('a house with doors or stairs of its own keeps those', async () => {
    const { house } = await usual
    expect(atOnce(withInside(house, 'other'))).toEqual(house)
    // One room that says what furnishes it is enough of an answer.
    const changes = { 'square-3': { changes: { 'room-ground': { from: 'living' } } } }
    const { house: own, told } = await insideOf({ ...scenery, changes })
    expect([told, own.floors[0]!.rooms.length, !!thing(own, 'room-ground.sofa')]).toEqual([[], 1, true])
    // Things in it are known from outside, and wait for it in a frozen house.
    const without = {
      ...scenery,
      changes: { 'square-3': { changes: { ...changes['square-3'].changes, 'room-ground.sofa': 'none' } } },
    } as const
    const frozen = freezeScenery(without, await grow(without), ['square-3'])
    expect(frozen.changes!['square-3']).toMatchObject({ changes: { 'room-ground.sofa': 'none' } })
    const { house: bare } = await insideOf(frozen)
    expect([!!thing(bare, 'room-ground.sofa'), !!thing(bare, 'room-ground.coffeetable')]).toEqual([false, true])
  }, 30_000)

  test('is drawn in a house apart, and not in the others', async () => {
    const { all } = await usual
    const lib = new MaterialLibrary()
    const only = (grown: Grown): Grown => ({ ...grown, houses: [at(grown)] })
    const [bare, full] = [only(await grow(scenery)), only(all)]
    const inside = [bare, full].map((one) => trianglesIn(buildScenery(one, lib, { apart: ['square-3'] }).group))
    expect(inside[1]! - inside[0]!).toBeGreaterThan(20_000)
    const outside = [bare, full].map((one) => trianglesIn(buildScenery(one, lib).group))
    expect(outside[1]).toBe(outside[0])
  }, 30_000)
})
