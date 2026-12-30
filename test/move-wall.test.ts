/** Which walls meet: a wall that moves with what hangs on it, a room from a point, gaps that close. */
import { describe, expect, test } from 'bun:test'
import { buildingFaults } from '../src/house/building-check'
import { applyOps } from '../src/house/edit'
import { moveWall, type MoveOptions } from '../src/house/move-wall'
import { area } from '../src/house/plan'
import type { Floor, House, P2, Rect, Roof, Wall } from '../src/house/schema'
import { outlineAround } from '../src/house/walls'
import { testHouse } from './house'

const home = testHouse('en')

function moved(house: House, ids: string | string[], metres: number, options?: MoveOptions) {
  const { ops, notes } = moveWall(house, ids, metres, options)
  const { house: after } = applyOps(house, ops)
  expect(buildingFaults(after, house).map(({ message }) => message)).toEqual([])
  return { after, notes }
}
const why = (work: () => unknown): string => {
  try {
    work()
  } catch (error) {
    return (error as Error).message
  }
  return 'it works'
}
const wall = (house: House, id: string): Wall =>
  house.floors.flatMap(({ walls }) => walls).find((one) => one.id === id)!
const room = (house: House, id: string) =>
  house.floors.flatMap(({ rooms }) => rooms).find((one) => one.id === id)!.outline
const at = (house: House, id: string) => house.objects.find((one) => one.id === id)!.position
/** Where an opening is in the world. */
const place = (house: House, id: string): P2 => {
  const all = house.floors.flatMap(({ walls }) => walls)
  const one = all.find(({ openings }) => openings.some((opening) => opening.id === id))!
  const opening = one.openings.find((o) => o.id === id)!
  const share = opening.at / Math.hypot(one.to[0] - one.from[0], one.to[1] - one.from[1])
  return [0, 1].map((k) => one.from[k]! + (one.to[k]! - one.from[k]!) * share) as P2
}

describe('a wall that moves', () => {
  test('of all storeys: walls, rooms, roof and what stands against it come along', () => {
    const { after, notes } = moved(home, ['g-west', 'u-west'], 1)
    expect(wall(after, 'g-west')).toMatchObject({ from: [-1, 8], to: [-1, 0] })
    expect([wall(after, 'g-south').from, wall(after, 'g-north').to]).toEqual([[-1, 0], [-1, 8]]) // prettier-ignore
    // It begins at the same corner as before.
    expect(room(after, 'living')).toEqual([[-1, 0], [5, 0], [5, 8], [-1, 8]]) // prettier-ignore
    expect(after.roofs[0]!.rect).toEqual([-1.15, -0.15, 10.15, 8.15])
    // Windows in the walls that got longer stay where they are.
    expect(place(after, 'front-door')).toEqual(place(home, 'front-door'))
    expect(at(after, 'fireplace')[0]).toBeCloseTo(at(home, 'fireplace')[0] - 1)
    expect(at(after, 'sofa')).toEqual(at(home, 'sofa'))
    expect(notes).toEqual([])
    expect(home.roofs[0]!.rect).toEqual([-0.15, -0.15, 10.15, 8.15])
  })

  test('of one storey says what stayed, and a terrace still ends at the house', () => {
    const { after, notes } = moved(home, 'g-north', 1)
    expect(notes[0]).toContain('moveWall("u-north", 1, {to: "north"}) moves it, too; else add a flat roof')
    expect(after.roofs).toEqual(home.roofs)
    const terrace = after.scene.zones.find(({ id }) => id === 'terrace')!
    expect(Math.min(...terrace.outline.map(([, y]) => y))).toBeCloseTo(9.15)
    // The other storey after that takes the roof along.
    expect(moved(after, 'u-north', 1, { to: 'north' }).after.roofs[0]!.rect[3]).toBeCloseTo(9.15)
    // The flat roof of the garage meets the house.
    expect(moved(home, 'g-east', 0.4).after.roofs[1]!.rect[0]).toBeCloseTo(10.55)
  })

  test('two that lie opposite take the roof and the building along as they are', () => {
    const { after } = moved(home, ['g-west', 'u-west', 'g-east', 'u-east'], 0.4, { to: 'east' })
    expect(after.roofs[0]!.rect).toEqual([0.25, -0.15, 10.55, 8.15])
    const block = { ...home, building: { storeys: 2, storey: 0, rect: [-0.15, -0.15, 10.15, 8.15] as Rect } }
    const { ops } = moveWall(block, ['g-south', 'g-north'], 0.5, { to: 'north' })
    expect(applyOps(block, ops).house.building!.rect).toEqual([-0.15, 0.35, 10.15, 8.65])
  })

  test('what lies over each other on two storeys carries the edge of a building once', () => {
    const corners: P2[] = [[0, 0], [10, 0], [10, 5], [10, 8], [0, 8]] // prettier-ignore
    const floors = home.floors.slice(0, 2).map((floor, f): Floor => ({
      ...floor,
      walls: corners.map((from, i) => ({ id: `${f}-${i}`, from, to: corners[(i + 1) % 5]!, thickness: 0.3, exterior: true, openings: [] })), // prettier-ignore
      rooms: [{ ...floor.rooms[0]!, id: `room-${f}`, outline: corners.filter((_, i) => i !== 2) }],
    }))
    const building = { storeys: 2, storey: 0, rect: [-0.15, -0.15, 10.15, 8.15] as Rect }
    const block: House = { ...home, floors, building, objects: [], roofs: [] }
    const rect = (ids: string[]) => applyOps(block, moveWall(block, ids, 1, { to: 'west' }).ops).house.building!.rect
    // 5 of 8 m in the east, twice.
    expect(rect(['0-4', '1-4', '0-1', '1-1'])).toEqual([-1.15, -0.15, 10.15, 8.15])
    expect(rect(['0-1', '1-1'])).toEqual([-0.15, -0.15, 10.15, 8.15])
    expect(rect(['0-1', '1-2'])).toEqual([-0.15, -0.15, 9.15, 8.15])
  })

  test('goes into the room `to` names, also with a minus', () => {
    expect(moveWall(home, 'g-hall-west', -0.5, { to: 'living' })).toEqual(
      moveWall(home, 'g-hall-west', 0.5, { to: 'living' }),
    )
  })

  test('between two rooms takes from one what it gives to the other', () => {
    const { after, notes } = moved(home, 'g-hall-west', 0.5, { to: 'living' })
    const both = (house: House) => ['living', 'hall'].reduce((sum, id) => sum + area(room(house, id)), 0)
    expect(both(after)).toBeCloseTo(both(home))
    expect(area(room(after, 'hall'))).toBeCloseTo(2.5 * 8)
    // The sofa has its back there, the dresser is at the other wall.
    expect([at(after, 'sofa')[0], at(after, 'living-picture')[0]]).toEqual([3.94, 4.41])
    expect(at(after, 'hall-dresser')).toEqual(at(home, 'hall-dresser'))
    expect(notes[0]).toContain('stairs stood at that wall and stayed')
    expect(moved(home, 'g-hall-west', 0.5, { to: 'west' }).after).toEqual(after)
    expect(moved(home, 'g-hall-west', -0.5, { to: 'east' }).after).toEqual(after)
  })

  test('only along one room: the rest becomes a wall of its own, with a step between them', () => {
    const { after } = moved(home, 'g-south', 1, { only: 'living' })
    expect(wall(after, 'g-south')).toMatchObject({ from: [0, -1], to: [5, -1] })
    expect(wall(after, 'g-south-2')).toMatchObject({ from: [5, 0], to: [10, 0], exterior: true })
    expect(wall(after, 'g-south-3')).toMatchObject({ from: [5, 0], to: [5, -1], thickness: 0.3, exterior: true })
    for (const id of ['front-door', 'kitchen-window']) expect(place(after, id)).toEqual(place(home, id))
    expect(place(after, 'living-window-south')).toEqual([2.5, -1])
    expect([room(after, 'hall'), room(after, 'kitchen')]).toEqual([room(home, 'hall'), room(home, 'kitchen')])
    // Inwards the wall to the hall begins later, and a piece of the front takes its place.
    const back = moved(home, 'g-south', -0.8, { only: 'living' }).after
    expect(wall(back, 'g-hall-west').from).toEqual([5, 0.8])
    expect(wall(back, 'g-south-3')).toMatchObject({ from: [5, 0], to: [5, 0.8], exterior: true })
    expect(place(back, 'living-door')).toEqual(place(home, 'living-door'))
  })

  test('beside slanted ones goes along them', () => {
    const slanted = structuredClone(home)
    const floor = slanted.floors[0]!
    // The south wall is shorter than the north one: the west wall leans.
    Object.assign(
      floor.walls.find(({ id }) => id === 'g-west')!,
      { to: [2, 0] },
    )
    Object.assign(
      floor.walls.find(({ id }) => id === 'g-south')!,
      { from: [2, 0], openings: [] },
    )
    floor.rooms.find(({ id }) => id === 'living')!.outline = [[2, 0], [5, 0], [5, 8], [0, 8]] // prettier-ignore
    const { after } = moved(slanted, 'g-south', 2)
    expect(wall(after, 'g-south').from).toEqual([2.5, -2])
    expect(wall(after, 'g-west').to).toEqual([2.5, -2])
    expect(room(after, 'living')[0]).toEqual([2.5, -2])
  })

  test('too far changes nothing and says how far it goes', () => {
    expect(why(() => moveWall(home, 'g-east', 1))).toBe(
      'moveWall: garage-door in garage-south would have no room any more; at most 0.5 m that way',
    )
    expect(why(() => moveWall(home, 'g-hall-west', 6, { to: 'living' }))).toMatch(/at most 4\.\d m that way/)
    expect(why(() => moveWall(home, 'g-hall-west', 2.5, { to: 'hall' }))).toMatch(
      /g-hall-east is in the way; at most 1/,
    )
    expect(why(() => moveWall(home, 'g-hall-west', 1))).toBe(
      'moveWall: which way does g-hall-west go? {to: "living"} or {to: "hall"}',
    )
    expect(why(() => moveWall(home, 'g-south', 1, { to: 'east' }))).toContain("it can't go there")
    expect(why(() => moveWall(home, 'g-south', 1, { only: 'study' }))).toContain("isn't a room along g-south")
    expect(why(() => moveWall(home, ['g-south', 'g-west'], 1))).toContain('one after the other')
  })
})

describe('a room from a point', () => {
  const empty = structuredClone(home)
  empty.floors[0]!.rooms = []
  empty.objects = []
  const ground = empty.floors[0]!

  test('has the outline its walls make', () => {
    for (const { id, outline } of home.floors[0]!.rooms) {
      const middle = [0, 1].map((k) => outline.reduce((sum, p) => sum + p[k]!, 0) / outline.length) as P2
      const found = outlineAround(ground, middle)
      expect([id, area(found)]).toEqual([id, area(outline)])
      expect(found).toHaveLength(outline.length)
    }
    const item = { kind: 'room', id: 'kitchen', name: 'Kitchen', at: [8, 2] }
    const { house } = applyOps(empty, [{ op: 'add', to: 'ground', item }])
    expect(area(room(house, 'kitchen'))).toBeCloseTo(13.5)
    expect(house.floors[0]!.rooms[0]).not.toHaveProperty('at')
    expect(why(() => applyOps(house, [{ op: 'add', to: 'ground', item: { ...item, id: 'other' } }]))).toContain(
      '"kitchen" is at [8, 2] already',
    )
  })

  test('is not cut by a wall that ends in it, nor open for a small gap; a large one is named', () => {
    const floor: Floor = structuredClone(ground)
    const stub: Wall = { id: 'stub', from: [2, 0], to: [2, 3], thickness: 0.12, exterior: false, openings: [] }
    floor.walls.push(stub)
    expect(area(outlineAround(floor, [1, 5]))).toBeCloseTo(40)
    const between = floor.walls.find(({ id }) => id === 'g-kitchen-study')!
    between.to = [9.7, 4.5]
    expect(area(outlineAround(floor, [8, 2]))).toBeCloseTo(13.5)
    between.to = [9, 4.5]
    // Kitchen and study are one now.
    expect(area(outlineAround(floor, [8, 2]))).toBeCloseTo(24)
    floor.walls.find(({ id }) => id === 'g-south')!.to = [9, 0]
    expect(why(() => outlineAround(floor, [8, 2]))).toContain(
      "don't close: no other wall is at the end of g-south at [9, 0]",
    )
  })
})

test('new walls go up to the next one, new rooms to the middle of their walls', () => {
  const item = { kind: 'wall', id: 'new', from: [2.5, 0.27], to: [2.5, 7.7] }
  const { house, joined } = applyOps(home, [{ op: 'add', to: 'ground', item }])
  expect([wall(house, 'new').from, wall(house, 'new').to]).toEqual([[2.5, 0], [2.5, 8]]) // prettier-ignore
  expect(joined[0]).toBe('wall new stopped 12 cm short of g-south: it goes up to it now')
  // Further away it is meant so, and walls that are there stay as they are.
  const far = applyOps(home, [{ op: 'add', to: 'ground', item: { ...item, from: [2.5, 0.5] } }])
  expect(wall(far.house, 'new').from).toEqual([2.5, 0.5])
  expect(applyOps(home, [{ op: 'set', id: 'g-hall-west', item: { from: [5, 0.3] } }]).joined).toEqual([])

  const bare = structuredClone(home)
  bare.floors[0]!.rooms = bare.floors[0]!.rooms.filter(({ id }) => id !== 'kitchen')
  const outline = [[7.06, 0.15], [9.85, 0.15], [9.85, 4.44], [7.06, 4.44]] // prettier-ignore
  const added = applyOps(bare, [{ op: 'add', to: 'ground', item: { kind: 'room', id: 'kitchen', outline } }])
  expect(room(added.house, 'kitchen')).toEqual([[7, 0], [10, 0], [10, 4.5], [7, 4.5]]) // prettier-ignore
  expect(added.joined).toEqual([
    'the outline of kitchen ran along the faces of its walls: it goes along their middles now',
  ])
})

test('what stands before one wall goes with it, what reaches over the storeys only with all of them', () => {
  const front = (id: string, low: number, high: number) => ({
    ...{ id, type: 'custom', position: [5, -0.2], rotation: 0 },
    parts: [{ shape: 'box', size: [9.8, 0.1, high - low], at: [0, 0, low], surface: 'wood' }],
  })
  const all = [front('beams-below', 0.2, 2.6), front('beams-above', 2.95, 5.4), front('facade', 0, 5.4)]
  const { house } = applyOps(home, all.map((item) => ({ op: 'add', to: 'objects', item }))) // prettier-ignore
  const y = (after: House) => all.map(({ id }) => at(after, id)[1])
  const ground = moved(house, 'g-south', 1)
  expect(y(ground.after)).toEqual([-1.2, -0.2, -0.2])
  expect(ground.notes[0]).toContain('facade stood at that wall and stayed')
  expect(y(moved(house, ['g-south', 'u-south'], 1).after)).toEqual([-1.2, -1.2, -1.2])
})

test('cables and outlets in the wall come along', () => {
  const thing = (type: string, id: string, room: string, against: string) => ({
    op: 'add',
    to: 'objects',
    item: { type, id, place: { room, against } },
  })
  const { house } = applyOps(home, [
    thing('fusebox', 'box', 'hall', 'east'),
    thing('socket', 'socket', 'living', 'west'),
    { op: 'add', to: 'lines', item: { type: 'power', id: 'cable', stops: ['box', 'socket'] } },
  ])
  const { after } = moved(house, ['g-west', 'u-west'], 1)
  const [was, is] = [house, after].map(({ lines }) => lines![0]!.path)
  expect(is![0]).toEqual(was![0])
  expect(is!.at(-1)).toEqual([was!.at(-1)![0] - 1, was!.at(-1)![1], was!.at(-1)![2]])
  expect(is).toHaveLength(was!.length)
})

// Small floor plans for what the example house doesn't have: slanted walls, walls in pieces.
const line = (id: string, from: P2, to: P2, exterior = false): Wall => ({
  ...{ id, from, to, exterior, openings: [] },
  thickness: exterior ? 0.3 : 0.12,
})
const [south, ...others] = [
  line('south', [0, 0], [10, 0], true),
  line('east', [10, 0], [10, 8], true),
  line('north', [10, 8], [0, 8], true),
  line('west', [0, 8], [0, 0], true),
]
const inPieces = (at: number) => [line('s1', [0, 0], [at, 0], true), line('s2', [at, 0], [10, 0], true), ...others]
const whole: P2[] = [[0, 0], [10, 0], [10, 8], [0, 8]] // prettier-ignore
function plain(walls: Wall[], rooms: Record<string, P2[]> = {}, roofs: Roof[] = []): House {
  const { lines: _, building: __, ...house } = structuredClone(home)
  const floor = house.floors[0]!
  const all = Object.entries(rooms).map(([id, outline]) => ({ ...floor.rooms[0]!, id, name: id, outline }))
  const floors = [{ ...floor, walls: structuredClone(walls), rooms: all }]
  return { ...house, floors, roofs, objects: [], scene: { ...house.scene, zones: [] } }
}

describe('a wall that moves in a plan that is not simple', () => {
  test('has an end to how far', () => {
    expect(why(() => moveWall(home, 'g-south', 1e16))).toContain('metres are 100 at most')
  })

  test('does not go through a slanted wall that begins beside it and crosses its way', () => {
    const house = plain([south!, ...others, line('short', [5, 3], [5, 5]), line('slant', [6, 1], [2, 5])])
    expect(why(() => moveWall(house, 'short', 2, { to: 'west' }))).toContain('slant is in the way')
  })

  test('leaves no slanted wall behind outside the house', () => {
    const house = plain([south!, ...others, line('slant', [0, 0], [4, 4])])
    expect(why(() => moveWall(house, 'south', -1))).toContain('slant ends at the same corner, at a slant')
    const { after } = moved(house, 'south', 1)
    expect(wall(after, 'west').to).toEqual([0, -1])
    expect(wall(after, 'slant')).toEqual(wall(house, 'slant'))
  })

  test('along one room between walls at two slants: each room follows the corners of its own', () => {
    const rooms: Record<string, P2[]> = {
      a: [[0, 0], [4, 0], [5, 4], [0, 4]], // prettier-ignore
      b: [[4, 0], [10, 0], [10, 4], [5, 4]], // prettier-ignore
      c: [[0, 4], [5, 4], [7, 8], [0, 8]], // prettier-ignore
      d: [[5, 4], [10, 4], [10, 8], [7, 8]], // prettier-ignore
    }
    const inner = [line('mid', [0, 4], [10, 4]), line('low', [4, 0], [5, 4]), line('up', [5, 4], [7, 8])]
    const { after } = moved(plain([south!, ...others, ...inner], rooms), 'mid', 1, { to: 'north', only: 'a' })
    expect(wall(after, 'mid').to).toEqual([5.5, 5])
    // The upper wall leads; from its corner room a goes back to where the lower one ends.
    expect(room(after, 'a')).toEqual([[0, 0], [4, 0], [5, 4], [5.5, 5], [0, 5]]) // prettier-ignore
    expect(room(after, 'c')).toEqual([[0, 5], [5.5, 5], [7, 8], [0, 8]]) // prettier-ignore
    expect([room(after, 'b'), room(after, 'd')]).toEqual([rooms.b!, rooms.d!])
  })

  test('leaves a short piece beside it where it is, in the outline as well', () => {
    const { after } = moved(plain(inPieces(0.3), { a: whole }), 's2', 1)
    expect(room(after, 'a')).toEqual([[0, 0], [0.3, 0], [0.3, -1], [10, -1], [10, 8], [0, 8]]) // prettier-ignore
  })

  test('takes the roof along only when it carries all of the edge', () => {
    const roof: Roof = { ...home.roofs[1]!, rect: [-0.15, -0.15, 10.15, 8.15] }
    const { after, notes } = moved(plain(inPieces(1), { a: whole }, [roof]), 's2', -1)
    expect(after.roofs[0]!.rect).toEqual(roof.rect)
    expect(notes[0]).toContain('still covers only what it did')
  })

  test('that ends in the middle of a door then is told', () => {
    const house = plain([south!, ...others, line('between', [5, 0], [5, 8])])
    const door = home.floors[0]!.walls[0]!.openings.find(({ id }) => id === 'front-door')!
    house.floors[0]!.walls[0]!.openings = [{ ...door, at: 6 }]
    const { warnings } = applyOps(house, moveWall(house, 'between', 1, { to: 'east' }).ops)
    expect(warnings.join()).toContain('front-door meets the wall between')
  })
})

test('a room around another one that hangs on none of its walls has no outline', () => {
  const inner = [
    line('i1', [3, 3], [5, 3]),
    line('i2', [5, 3], [5, 5]),
    line('i3', [5, 5], [3, 5]),
    line('i4', [3, 5], [3, 3]),
  ]
  const floor = plain([south!, ...others, ...inner]).floors[0]!
  expect(why(() => outlineAround(floor, [1, 1]))).toContain('all around another one, at [3, 3]')
  expect(area(outlineAround(floor, [4, 4]))).toBeCloseTo(4)
})

test('a gap in one line closes; a corner the other wall does not reach stays open', () => {
  const added = (walls: Wall[], from: P2, to: P2) => {
    const { house } = applyOps(plain(walls), [{ op: 'add', to: 'ground', item: { kind: 'wall', id: 'new', from, to } }])
    return [wall(house, 'new').from, wall(house, 'new').to]
  }
  expect(added([line('old', [5, 0], [5, 4])], [5, 4.15], [5, 8])).toEqual([[5, 4], [5, 8]]) // prettier-ignore
  expect(added([line('old', [10, 0.2], [10, 8], true)], [0, 0], [9.8, 0])).toEqual([[0, 0], [9.8, 0]]) // prettier-ignore
  expect(added([line('old', [10, 0], [10, 8], true)], [0, 0], [9.8, 0])).toEqual([[0, 0], [10, 0]]) // prettier-ignore
})
