import { expect, test } from 'bun:test'
import { blankFlat, blankHouse } from '../src/house/blank'
import { Grid } from '../src/house/grid'
import { bounds, pointInPolygon } from '../src/house/plan'
import { frontDoor } from '../src/house/names'
import { shutRooms } from '../src/house/route'
import { isStairs } from '../src/house/stairs'
import { startAt } from '../src/house/walk'
import { isGoal, obstaclesOf, Ways } from '../src/house/ways'
import {
  fillProps,
  findWay,
  type House,
  type HouseObject,
  type NoWay,
  type Opening,
  type P2,
  type P3,
  type Way,
} from '../src/index'
import { growHouse } from '../src/scenery/house'
import { testHouse } from './house'

const house = testHouse('en')
const GATE = { position: [6, -8] as P2, floor: undefined }

const wayIn = (home: House, ...ends: [Parameters<typeof findWay>[1], Parameters<typeof findWay>[2]]): Way => {
  const way = findWay(home, ...ends)
  if ('why' in way) throw new Error(way.why)
  return way
}
const doorsOf = (way: Way) => way.doors.map(({ id }) => id)
const without = (...ids: string[]): House => ({
  ...house,
  objects: house.objects.filter(({ id }) => !ids.includes(id)),
})

test('from the garden to a bed upstairs: through the doors in their order, over the stairs', () => {
  const way = wayIn(house, GATE, 'double-bed')
  expect(doorsOf(way)).toEqual(['front-door', 'bedroom-door'])
  expect(way.points[0]).toEqual({ position: [6, -8], floor: undefined, height: 0 })
  expect(way.facing).toEqual([2.4, 2.85])
  const end = way.points.at(-1)!
  expect([end.floor, end.height]).toEqual(['upper', 3])
  // The storeys one after another, never down again, and each door where the way is at that metre.
  expect([...new Set(way.points.map(({ floor }) => floor))]).toEqual([undefined, 'ground', 'upper'])
  for (const [i, { height }] of way.points.entries())
    expect(height).toBeGreaterThanOrEqual(way.points[i - 1]?.height ?? 0)
  let [length, at] = [0, -1]
  for (const [i, { position, height }] of way.points.entries()) {
    const last = way.points[i - 1]
    if (last) length += Math.hypot(position[0] - last.position[0], position[1] - last.position[1], height - last.height)
    if (Math.abs(length - way.doors[0]!.at) < 0.05) at = i
  }
  expect(length).toBeCloseTo(way.length, 0)
  expect(way.points[at]!.position[1]).toBeCloseTo(0)
})

test('a way back is as long, and it goes around what stands there', () => {
  const [up, down] = [wayIn(house, 'sofa', 'bath'), wayIn(house, 'bath', 'sofa')]
  expect(Math.abs(up.length - down.length)).toBeLessThan(1)
  expect(doorsOf(up)).toEqual(['living-door', 'bath-door'])
  expect(doorsOf(down)).toEqual(['bath-door', 'living-door'])
  // On the ground floor: along the way nothing is under the feet of whoever walks. Stairs are walked on.
  const things = house.objects.filter(({ floor, type }) => floor === 'ground' && type !== 'stairs' && type !== 'chair')
  const flat = up.points.filter(({ floor, height }) => floor === 'ground' && height < 0.2)
  for (const [i, { position: to }] of flat.entries()) {
    const from = flat[i - 1]?.position ?? to
    for (let k = 0; k <= 20; k++) {
      const point: P2 = [from[0] + ((to[0] - from[0]) * k) / 20, from[1] + ((to[1] - from[1]) * k) / 20]
      const met = things.filter((one) => obstaclesOf(house, one).some(({ outline }) => pointInPolygon(point, outline)))
      expect(met.map(({ id }) => id)).toEqual([])
    }
  }
})

test('to a room, to a door, to a table among its chairs', () => {
  const kitchen = wayIn(house, 'hall', 'kitchen')
  expect(doorsOf(kitchen)).toEqual(['kitchen-door'])
  expect(pointInPolygon(kitchen.points.at(-1)!.position, house.floors[0]!.rooms[2]!.outline)).toBe(true)
  expect(kitchen.facing).toBeUndefined()
  // It ends before the door, not behind it.
  expect(wayIn(house, 'hall', 'kitchen-door').points.at(-1)!.position[0]).toBeLessThan(7)
  expect(wayIn(house, 'kitchen', 'kitchen-door').points.at(-1)!.position[0]).toBeGreaterThan(7)
  expect(doorsOf(wayIn(house, 'hall', 'dining-table'))).toEqual(['living-door'])
})

test('why there is no way', () => {
  const why = (home: House, from: string, to: string) => (findWay(home, from, to) as NoWay).why
  expect(why(house, 'hall', 'attic')).toBe('there is no thing, door, room or zone "attic"')
  expect(why(house, 'hall', 'kitchen-window')).toBe('nobody walks through kitchen-window')
  // A shelf right behind the only door of the study.
  const shut = structuredClone(house)
  shut.objects.push({
    ...house.objects.find(({ id }) => id === 'bookshelf')!,
    id: 'rack',
    position: [7.4, 6.4],
    rotation: 90,
  })
  expect(why(shut, 'hall', 'desk')).toContain('rack is in the way')
  const walled = structuredClone(house)
  for (const wall of walled.floors[0]!.walls) wall.openings = wall.openings.filter(({ id }) => id !== 'study-door')
  expect(why(walled, 'hall', 'desk')).toContain('no door')
  expect(why(without('stairs'), 'hall', 'double-bed')).toMatch(/stairs/)
})

test('starts and ends that are odd', () => {
  const at = (x: number, y: number, floor?: string) => ({ position: [x, y] as P2, floor })
  const same = wayIn(house, at(6, 1, 'ground'), at(6, 1, 'ground'))
  expect([same.length, same.doors]).toEqual([0, []])
  expect(findWay(house, at(6, 1, 'attic'), 'sofa')).toEqual({ why: 'there is no storey "attic"' })
  expect(findWay(house, at(Number.NaN, 1, 'ground'), 'sofa')).toEqual({ why: 'NaN, 1 is no point of the plan' })
  expect(findWay(house, at(1e7, 0), 'sofa')).toEqual({ why: 'there is nowhere to stand at 10000000, 0' })
})

/** Two rooms side by side, 8 m long, with a thin wall between them at x = 4; `open`: what is in that wall. */
const twoRooms = (open: Opening[], objects: HouseObject[] = [], zones: House['scene']['zones'] = []): House => {
  const wall = (id: string, from: P2, to: P2, openings: Opening[] = []) => ({
    id,
    from,
    to,
    thickness: 0.1,
    exterior: id !== 'w',
    openings,
  })
  const room = (id: string, x: number) => ({ id, name: id, floor: 'wood', walls: '#eeeeee', outline: [[x, 0], [x + 4, 0], [x + 4, 4], [x, 4]] as P2[] }) // prettier-ignore
  const door = { ...house.floors[0]!.walls[0]!.openings.find(({ id }) => id === 'front-door')!, id: 'in', at: 2 }
  const walls = [
    wall('s', [0, 0], [8, 0], [door]),
    wall('e', [8, 0], [8, 4]),
    wall('n', [8, 4], [0, 4]),
    wall('o', [0, 4], [0, 0]),
    wall('w', [4, 0], [4, 4], open),
  ]
  const floor = { ...house.floors[0]!, id: 'one', walls, rooms: [room('left', 0), room('right', 4)] }
  return { ...house, floors: [floor], objects, scene: { ...house.scene, plot: [-12, -12, 20, 16], zones } } as House
}

test('never through a wall, also not with the last step', () => {
  const at = (x: number) => ({ position: [x, 3] as P2, floor: 'one' })
  expect(findWay(twoRooms([]), at(2), at(4.3))).toHaveProperty('why')
  const door = { ...house.floors[0]!.walls[0]!.openings.find(({ id }) => id === 'front-door')!, id: 'between', at: 1 }
  expect(doorsOf(wayIn(twoRooms([door]), at(2), at(4.3)))).toEqual(['between'])
})

test('outside: over a terrace, and around what is wider than the way there', () => {
  const zones = [{ id: 'deck', name: 'Deck', type: 'terrace', elevation: 0.3, outline: [[2, -6], [4, -6], [4, -3], [2, -3]] }] // prettier-ignore
  const home = twoRooms([], [], zones as unknown as House['scene']['zones'])
  const at = (x: number, y: number) => ({ position: [x, y] as P2, floor: undefined })
  expect(wayIn(home, at(0, -5), at(6, -5)).points.map(({ height }) => height)).toEqual([0, 0, 0.3, 0.3, 0, 0])
  const hedge = {
    ...house.objects.find(({ id }) => id === 'hedge-1')!,
    position: [3, -8] as P2,
    rotation: 0,
    size: [12, 0.6, 2] as P3,
  }
  // Left and right of it is more plot, but further from the house than one looks first.
  const garden = { ...twoRooms([], [{ ...hedge, rotation: 90, position: [4, 0] }]), floors: [] }
  expect(wayIn(garden, at(2, 0), at(6, 0)).length).toBeGreaterThan(12)
})

test('through a gate in a wall made of one board, not through the board', () => {
  /** Across the whole plot, 12 m and more: cut into even pieces the gate would be lost. */
  const wall = (gate: 'arch' | 'hole' | 'none'): House => {
    const [w, , e] = house.scene.plot
    const [left, right] = [w - 7, e - 7]
    const arch: P2[] = [[1.6, 0], [1.6, 1.7], [1.3, 2.1], [0.9, 2.1], [0.6, 1.7], [0.6, 0]] // prettier-ignore
    const foot = arch.map(([x, y]): P2 => [x, y || 0.02])
    const part = {
      shape: 'outline' as const,
      outline: [[left, 0], [left, 2.6], [right, 2.6], [right, 0], ...(gate === 'arch' ? arch : [])] as P2[], // prettier-ignore
      ...(gate === 'hole' && { holes: [foot] }),
      thick: 0.3,
    }
    const yard: HouseObject = { id: 'yard', type: 'custom', position: [7, -4], rotation: 0, parts: [part] }
    return { ...house, objects: [...house.objects, yard] }
  }
  for (const gate of ['arch', 'hole'] as const) {
    const { points } = wayIn(wall(gate), GATE, 'front-door')
    const i = points.findIndex(({ position }) => position[1] > -4)
    const [a, b] = [points[i - 1]!.position, points[i]!.position]
    const x = a[0] + ((b[0] - a[0]) * (-4 - a[1])) / (b[1] - a[1])
    expect(Math.abs(x - 8.1)).toBeLessThan(0.3)
  }
  expect((findWay(wall('none'), GATE, 'front-door') as NoWay).why).toContain('yard is in the way')
})

test('a gate in a very long wall is no narrower than it is', () => {
  const outline: P2[] = [[-30, 0], [-30, 2.6], [30, 2.6], [30, 0], [1.95, 0], [1.95, 2.1], [1, 2.1], [1, 0]] // prettier-ignore
  const wall: HouseObject = { id: 'long', type: 'custom', position: [0, 0], rotation: 0, parts: [{ shape: 'outline', outline, thick: 0.3 }] } // prettier-ignore
  const low = obstaclesOf({ objects: [] }, wall).filter((one) => one.low < 1)
  expect(low.some(({ box: [w, , e] }) => w < 1.9 && e > 1.05)).toBe(false)
  expect(Math.max(...low.map(({ box }) => box[0]).filter((w) => w < 1))).toBeLessThan(1)
  expect(low.reduce((sum, { box: [w, , e] }) => sum + e - w, 0)).toBeCloseTo(59.05)
})

test('stairs in the garden, and nobody begins on stairs', () => {
  const on = findWay(house, { position: [5.55, 5.9], floor: 'ground' }, 'sofa') as NoWay
  expect(on.why).toContain('is on stairs')
  const start = wayIn(house, { position: [6, 1], floor: 'ground' }, { position: [6, 1], floor: 'ground' })
  expect(start.points.length).toBe(2)
  // Upstairs has a door to the outside, and stairs lead up to it.
  const home = twoRooms([])
  const [below] = home.floors
  const upper = structuredClone(below!)
  Object.assign(upper, { id: 'two', elevation: 2.9 })
  for (const one of [...upper.walls, ...upper.rooms]) one.id += '-two'
  for (const wall of upper.walls) for (const door of wall.openings) door.id = 'up'
  const stairs = {
    ...house.objects.find(({ id }) => id === 'stairs')!,
    floor: undefined,
    position: [2, -2.3] as P2,
    rotation: 0,
    size: [1, 3.4, 2.9] as P3,
  }
  const way = wayIn(
    { ...home, floors: [below!, upper], objects: [stairs] },
    { position: [6, -4], floor: undefined },
    'left-two',
  )
  expect(doorsOf(way)).toEqual(['up'])
  expect(way.points.at(-1)!.height).toBe(2.9)
})

test('a flat: one step up at its door, and upstairs no way to the garden', () => {
  const flat = (storey: number) =>
    blankFlat('Flat', storey, { floor: 'Flat', room: 'Room', stairwell: 'Stairs', balcony: 'Balcony' })
  const below = flat(0)
  // A corner of this way lies right in the doorway.
  const way = wayIn(below, startAt(below, undefined), 'room-1')
  const [door] = way.doors
  const outside = way.points.findLast(({ floor }) => floor === undefined)!
  const [x, y] = way.points[way.points.indexOf(outside) + 1]!.position
  expect(door!.id).toBe('balcony-door')
  expect(Math.hypot(x - outside.position[0], y - outside.position[1])).toBeCloseTo(0.6, 1)
  const above = flat(2)
  expect(doorsOf(wayIn(above, 'stairwell', 'balcony'))).toEqual(['front-door', 'balcony-door'])
  expect(findWay(above, GATE, 'room-1')).toEqual({ why: "one doesn't get outside from here: it is a flat upstairs" })
})

test('a way leads where the check of a room says one gets', async () => {
  const grown = (await growHouse({ from: 'timber', seed: 2 })).house!
  const home = (await fillProps(grown, {}, {} as never)).house
  let last = 7
  const random = () => (last = (last * 48271) % 2147483647) / 2147483647
  // Rooms with a single door and no stairs: there both begin at the same place.
  const rooms = home.floors.flatMap((floor) =>
    floor.rooms.flatMap((room) => {
      const here = home.objects.filter((one) => one.floor === floor.id && pointInPolygon(one.position, room.outline))
      const ways = new Ways(floor, room)
      const doors = [...ways.reach([]).doors.keys()]
      const goals = here.filter((one) => isGoal(home, one))
      const isPlain = doors.length === 1 && goals.length && !here.some(({ type }) => isStairs(type))
      return isPlain ? [{ floor, room, here, ways, door: doors[0]!, goals }] : []
    }),
  )
  expect(rooms.length).toBeGreaterThan(1)
  let [reached, shut, differs] = [0, 0, 0]
  for (let i = 0; i < 120; i++) {
    const { floor, room, here, ways, door, goals } = rooms[i % rooms.length]!
    const [w, s, e, n] = bounds(room.outline)
    const block: HouseObject = {
      id: 'block',
      type: 'shelf',
      floor: floor.id,
      position: [w + random() * (e - w), s + random() * (n - s)],
      rotation: random() < 0.5 ? 0 : 90,
      size: [2.2, 0.6, 1.8],
    }
    const goal = goals[Math.floor(random() * goals.length)]!.id
    const isUsed = ways.reach([...here, block]).used.has(goal)
    if (isUsed) reached++
    else shut++
    if (isUsed === 'why' in findWay({ ...home, objects: [...home.objects, block] }, door, goal)) differs++
  }
  expect(Math.min(reached, shut)).toBeGreaterThan(5)
  // The squares of the two lie differently, so a gap of just the width of a person may be one for one only.
  expect(differs).toBeLessThanOrEqual(2)
}, 60_000)

test('one gets into every room of a home from a style', async () => {
  // In these the doors were behind the stairs, or a wall was too short for one.
  const homes = [['crooked', 5], ['fachwerk', 14], ['coast', 2], ['coast', 5], ['adobe', 8]] as const // prettier-ignore
  for (const [from, seed] of homes) {
    const { house: home, problems } = await growHouse({ from, seed })
    expect([from, seed, shutRooms(home!, frontDoor(home!)!).map(({ id }) => id)]).toEqual([from, seed, []])
    expect(problems.filter(({ message }) => message.startsWith('nobody'))).toEqual([])
  }
  // The door to this one opens onto the stairwell.
  expect(shutRooms(house, 'front-door').map(({ id }) => id)).toEqual(['child'])
}, 60_000)

test('a style of one’s own hears of a room nobody gets into', async () => {
  const text = `export const room = { wide: [10, 10], deep: 12 }
export default () => (${JSON.stringify({ ...twoRooms([]), roofs: [], objects: [{ id: 'bed', type: 'bed', floor: 'one', position: [6, 2], rotation: 0 }], scene: { ...house.scene, plot: [-1, -2, 9, 8], zones: [] } })})`
  const { house: home, problems } = await growHouse({ from: 'own.style.ts' }, { styleOf: () => text })
  expect(home).toBeDefined()
  expect(problems.map(({ message }) => message)).toContainEqual(
    expect.stringMatching(/nobody gets into "right": no door/),
  )
})

test('Grid.near filters by predicate and skips checks on farther cells', () => {
  const grid = new Grid([0, 0, 10, 10])
  const cells = new Uint8Array(grid.count).fill(1)
  const hit = grid.near(cells, [5, 5], 10)
  let calls = 0
  const next = grid.near(cells, [5, 5], 10, (i) => {
    calls++
    return i !== hit
  })
  expect(next).not.toBe(hit)
  expect(next).toBeGreaterThanOrEqual(0)
  expect(calls).toBeLessThan(grid.count / 10)
})

test('findWay falls back when the nearest goal square is in an unreachable pocket', () => {
  const door = { ...house.floors[0]!.walls[0]!.openings.find(({ id }) => id === 'front-door')!, id: 'between', at: 1 }
  // Facing south against the north wall; a small corral leaves a free pocket right at its centre front while its ends remain reachable.
  const sofa: HouseObject = {
    id: 'couch',
    type: 'sofa',
    floor: 'one',
    position: [6, 3.45],
    rotation: 0,
    size: [2.4, 0.8, 0.8],
  }
  const blocker = (id: string, position: P2, rotation: number, width: number): HouseObject => ({
    id,
    type: 'shelf',
    floor: 'one',
    position,
    rotation,
    size: [width, 0.3, 1.8],
  })
  const pocket = twoRooms(
    [door],
    [sofa, blocker('b1', [6, 2.0], 0, 1.2), blocker('b2', [5.4, 2.55], 90, 1.1), blocker('b3', [6.6, 2.55], 90, 1.1)],
  )
  expect(doorsOf(wayIn(pocket, 'left', 'couch'))).toEqual(['between'])
  const shut = twoRooms([door], [sofa, blocker('wall-shelf', [6, 2.0], 0, 3.6)])
  expect((findWay(shut, 'left', 'couch') as NoWay).why).toContain('wall-shelf is in the way')
})

test('Ways handles a non-convex L-shaped room', () => {
  const outline: P2[] = [[0, 0], [6, 0], [6, 2.5], [2.5, 2.5], [2.5, 6], [0, 6]] // prettier-ignore
  const door = (id: string, at: number): Opening => ({
    ...house.floors[0]!.walls[0]!.openings.find(({ id: oid }) => oid === 'front-door')!,
    id,
    at,
  })
  const wall = (id: string, from: P2, to: P2, openings: Opening[] = []) => ({
    id,
    from,
    to,
    thickness: 0.2,
    exterior: true,
    openings,
  })
  const floor = {
    ...house.floors[0]!,
    id: 'l-floor',
    rooms: [{ id: 'l-room', name: 'L', floor: 'wood', walls: '#eeeeee', outline }],
    walls: [
      wall('w1', [0, 0], [6, 0], [door('d-east', 4.5)]),
      wall('w2', [6, 0], [6, 2.5]),
      wall('w3', [6, 2.5], [2.5, 2.5]),
      wall('w4', [2.5, 2.5], [2.5, 6]),
      wall('w5', [2.5, 6], [0, 6], [door('d-north', 1.25)]),
      wall('w6', [0, 6], [0, 0]),
    ],
  }
  const ways = new Ways(floor, floor.rooms[0]!)
  const open = ways.reach([])
  expect(open.isShut).toBe(false)
  expect([...open.doors.get('d-east')!]).toEqual([...open.doors.get('d-north')!])
  const barrier: HouseObject = {
    id: 'bar',
    type: 'shelf',
    floor: 'l-floor',
    position: [1.25, 2.5],
    rotation: 0,
    size: [2.2, 0.5, 1.8],
  }
  const split = ways.reach([barrier])
  expect([...split.doors.get('d-east')!]).not.toEqual([...split.doors.get('d-north')!])
})

test('two sides of a thing that begin on the same square: still the same of two equally long ways', () => {
  const home = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  home.objects.push(
    { id: 'table', type: 'table', floor: 'ground', position: [5, 7.38], rotation: 0 },
    { id: 'other', type: 'table', floor: 'ground', position: [5, 6.43], rotation: 0 },
    { id: 'chair', type: 'chair', floor: 'ground', position: [3.8, 7], rotation: 145 },
  )
  const way = wayIn(home, 'table', { floor: 'ground', position: [3.15, 6.89] })
  expect(way.length).toBe(0.47)
  expect(way.points[0]!.position).toEqual([3.45, 7.25])
})

test('the last step to a point is not through what stands before it', () => {
  const home = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  home.objects.push({ id: 'divider', type: 'shelf', size: [9.6, 0.3, 2], floor: 'ground', rotation: 0, position: [5, 4] }) // prettier-ignore
  const at = (y: number) => ({ floor: 'ground', position: [5, y] as P2 })
  for (const [from, to] of [
    [2, 4.5],
    [4.5, 2],
    [2, 5.5],
  ] as const)
    // prettier-ignore
    expect(findWay(home, at(from), at(to))).toEqual({ why: expect.stringContaining('divider is in the way') })
  home.objects[0]!.size = [9.6, 0.01, 2]
  expect(findWay(home, at(2), at(4.5))).toHaveProperty('why')
  // On this side of it one gets as near.
  expect(wayIn(home, at(2), at(3.5)).points.at(-1)!.position).toEqual([5, 3.5])
})
