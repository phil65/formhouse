import { expect, test } from 'bun:test'
import { openingRooms } from '../src/house/place'
import { inGerman } from '../src/de'
import { roofFootprint } from '../src/house/roof'
import { shutRooms } from '../src/house/route'
import * as root from '../src'
import { bounds, checkHouse, fillProps, findWay, type House, type Opening, quantities, type Room } from '../src'
import { type CorridorWishes, growCorridors } from '../src/scenery'
import { behindNoDoor } from '../src/scenery/corridors/doors'
import { BUILDINGS } from '../src/scenery/corridors/kinds'
import { framesOf, SHAPES, skeletonOf } from '../src/scenery/corridors/skeleton'

const school: CorridorWishes = { kind: 'school', rooms: { classroom: 12, gym: 1 } }
const kindOf = ({ id }: Room) => id.replace(/-\d+$/, '')
const corridors = (house: House) => house.floors[0]!.rooms.filter((room) => kindOf(room) === 'corridor')
const messages = (wishes: CorridorWishes) => growCorridors(wishes).problems.map(({ message }) => message)
/** Metres along the street and back from it, without the walls around. */
const sizeOf = (house: House) => {
  const [w, s, e, n] = bounds(house.floors[0]!.rooms.flatMap((room) => room.outline))
  return [Math.round((e - w) * 100) / 100, Math.round((n - s) * 100) / 100]
}
const count = (house: House, kind: string) => house.floors[0]!.rooms.filter((room) => kindOf(room) === kind).length

/** The area that rectangles cover together: what lies under two of them counts once. */
function covered(rects: number[][]): number {
  const cuts = (i: number) => [...new Set(rects.flatMap((rect) => [rect[i]!, rect[i + 2]!]))].sort((a, b) => a - b)
  const [xs, ys] = [cuts(0), cuts(1)]
  let area = 0
  for (const [i, x] of xs.slice(1).entries())
    for (const [j, y] of ys.slice(1).entries())
      if (rects.some(([a, b, c, d]) => a! <= xs[i]! && c! >= x && b! <= ys[j]! && d! >= y))
        area += (x - xs[i]!) * (y - ys[j]!)
  return area
}

/** Each opening with the rooms on its two sides. */
function openings(house: House): { opening: Opening; rooms: (Room | undefined)[]; outer: boolean }[] {
  const floor = house.floors[0]!
  return floor.walls.flatMap((wall) =>
    wall.openings.map((opening) => ({ opening, rooms: openingRooms(floor, wall, opening), outer: wall.exterior })),
  )
}

/** A building nothing is wrong with: every room has a door onto its corridor, light where people stay, and doors lead to it from the street. */
function quiet(wishes: CorridorWishes): House {
  const { house, problems } = growCorridors(wishes)
  expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
  expect(checkHouse(house)).toEqual([])
  expect(behindNoDoor(house!.floors[0]!, 'front-door')).toEqual([])
  const all = openings(house!)
  const lanes = corridors(house!)
  const table = BUILDINGS.school.rooms
  for (const room of house!.floors[0]!.rooms) {
    if (lanes.includes(room)) continue
    const own = all.filter(({ rooms }) => rooms.includes(room))
    const doors = own.filter(({ opening, outer }) => opening.type !== 'window' && !outer)
    expect(doors, room.id).toHaveLength(1)
    expect(lanes.some((lane) => doors[0]!.rooms.includes(lane)), room.id).toBe(true) // prettier-ignore
    const { light, from } = table[kindOf(room) as keyof typeof table] as { light?: true; from?: string }
    if (light) expect(own.some(({ opening, outer }) => opening.type === 'window' && outer), room.id).toBe(true) // prettier-ignore
    expect(room.from).toBe(from)
  }
  const front = all.find(({ opening }) => opening.id === 'front-door')!
  expect(front.outer).toBe(true)
  expect(front.rooms.map((room) => room?.id)).toContain('entrance')
  return house!
}

/** What one sees of a plan from afar: its outline and where the halls and the large rooms lie, in whole metres. */
const picture = (house: House) =>
  house.floors[0]!.rooms.filter((room) => ['corridor', 'gym', 'library', 'entrance'].includes(kindOf(room)))
    .map((room) => `${room.id} ${bounds(room.outline).map(Math.round)}`)
    .join('; ')

const seeds = Array.from({ length: 10 }, (_, i) => i + 1)
const grown = new Map<number, House>()

for (const seed of seeds)
  test(`a school of twelve classrooms and a gym, seed ${seed}`, () => {
    const house = quiet({ ...school, seed })
    grown.set(seed, house)
    const rooms = house.floors[0]!.rooms
    expect(rooms.filter((room) => room.from === 'classroom')).toHaveLength(12)
    expect(rooms.filter((room) => kindOf(room) === 'gym')).toHaveLength(1)
    // A bar and a wing: two corridors, and an outline of six or eight straight walls.
    expect(corridors(house)).toHaveLength(2)
    expect([6, 8]).toContain(house.floors[0]!.walls.filter((wall) => wall.exterior).length)
    // The gym is a hall across the end of a corridor, as wide as the rooms and the corridor together.
    const [w, s, e, n] = bounds(rooms.find((room) => room.id === 'gym')!.outline)
    expect([e - w, n - s].map((side) => Math.round(side * 10) / 10).sort()).toEqual([13, 19])
    const way = findWay(house, 'front-door', 'gym')
    expect('why' in way ? way.why : way.doors.at(-1)?.id).toBe('gym-door')
    // No gaps, nothing ragged and no roof twice where a wing leaves: the roofs are as large as what the rooms cover, with
    // the outer walls and the overhang around them.
    const roofed = Object.values(quantities(house).outside.roofs).reduce((sum, area) => sum + area, 0)
    const around = rooms
      .map(({ outline }) => bounds(outline))
      .map(([a, b, c, d]) => [a - 0.28, b - 0.28, c + 0.28, d + 0.28])
    expect(Math.abs(roofed - covered(around))).toBeLessThan(0.05)
    expect(Math.abs(roofed - covered(house.roofs.map(roofFootprint)))).toBeLessThan(0.05)
  })

test('ten seeds are not one school ten times', () => {
  const houses = seeds.map((seed) => grown.get(seed) ?? growCorridors({ ...school, seed }).house!)
  expect(new Set(houses.map(picture)).size).toBeGreaterThanOrEqual(8)
  // The wing at an end and in the middle, the gym at the bar and at the wing.
  const sides = new Set(houses.map((house) => house.floors[0]!.walls.filter((wall) => wall.exterior).length))
  expect([...sides].sort()).toEqual([6, 8])
  const lanesOfGym = houses.map((house) => {
    const gym = openings(house).find(({ opening }) => opening.id === 'gym-door')!
    return gym.rooms.find((room) => room && kindOf(room) === 'corridor')!.id
  })
  expect(new Set(lanesOfGym).size).toBe(2)
  expect(growCorridors({ ...school, seed: 3 }).house).toEqual(houses[2]!)
})

test('a trial: only formhouse/scenery has it', () => {
  expect(Object.keys(root).filter((name) => /corridor/i.test(name))).toEqual([])
})

test('from the front door into every room', () => {
  const house = grown.get(1) ?? growCorridors({ ...school, seed: 1 }).house!
  for (const room of house.floors[0]!.rooms) {
    const way = findWay(house, 'front-door', room.id)
    expect('why' in way ? way.why : '', room.id).toBe('')
  }
}, 60_000)

test('the skeleton is data before there are rooms', () => {
  const building = BUILDINGS.school
  expect(Object.keys(SHAPES)).toEqual(['bar', 'L', 'T', 'U', 'comb'])
  expect(framesOf('bar', 3, building).map(({ spine, wings }) => [spine, wings])).toEqual([
    [[0, 3], []],
    [[3, 0], []],
    [[1, 2], []],
    [[2, 1], []],
  ])
  // A wing has two bays at least and is no longer than the bar; an L is a T with nothing on one side.
  expect(framesOf('T', 6, building).map(({ spine, wings }) => [...spine, ...wings].join(' '))).toEqual([
    '1 3 2',
    '3 1 2',
    '2 2 2',
    '1 2 3',
    '2 1 3',
  ])
  expect(framesOf('L', 6, building).map(({ spine, wings }) => [...spine, ...wings].join(' '))).toEqual([
    '0 4 2',
    '4 0 2',
    '0 3 3',
    '3 0 3',
  ])
  const { lanes, rows, ends, parts } = skeletonOf({ shape: 'T', spine: [1, 3], wings: [2], door: 0 }, building)
  expect(lanes).toEqual([
    [0, 8, 49.4, 11],
    [15.6, 11, 18.6, 34.2],
  ])
  expect(parts).toEqual([
    [0, 0, 49.4, 19],
    [7.6, 19, 26.6, 34.2],
  ])
  expect(rows.map(({ at }) => at).sort()).toEqual([...Array(6).fill('corridor'), 'door', 'junction', 'junction'])
  expect(rows.filter(({ inner }) => inner).map(({ rect }) => rect)).toEqual([
    [7.6, 11, 15.6, 19],
    [18.6, 11, 26.6, 19],
  ])
  expect(ends.map(({ lane, side }) => [lane, side])).toEqual([
    [0, 3],
    [1, 2],
    [0, 1],
  ])
})

test('other shapes: one bar, and more wings than one', () => {
  const bar = quiet({ ...school, shape: 'bar' })
  expect(corridors(bar)).toHaveLength(1)
  expect(bar.floors[0]!.walls.filter((wall) => wall.exterior)).toHaveLength(4)
  const u = quiet({ rooms: { classroom: 16 }, shape: 'U', seed: 2 })
  expect(corridors(u)).toHaveLength(3)
  const comb = quiet({ rooms: { classroom: 24, gym: 2 }, shape: 'comb', seed: 4 })
  expect(corridors(comb)).toHaveLength(4)
  expect(comb.floors[0]!.rooms.filter((room) => kindOf(room) === 'gym')).toHaveLength(2)
})

test('toilets on both sides of every wing, and fewer of them in turns around the wings', () => {
  /** How many toilets lie beside each wing where it leaves the bar: within the depth of a room from its corridor. */
  const beside = (wishes: CorridorWishes) => {
    const house = growCorridors(wishes).house!
    const toilets = house.floors[0]!.rooms.filter((room) => kindOf(room) === 'toilets').map(({ outline }) =>
      bounds(outline),
    )
    return corridors(house)
      .slice(1)
      .map(({ outline: lane }) => {
        const [w, , e] = bounds(lane)
        return toilets.filter(([a, , c]) => (c > w - 8.1 && c < w + 0.1) || (a > e - 0.1 && a < e + 8.1)).length
      })
  }
  expect(beside({ rooms: { classroom: 24, gym: 2 }, shape: 'comb', seed: 4 })).toEqual([2, 2, 2])
  expect(beside({ rooms: { classroom: 16 }, shape: 'U', seed: 2 })).toEqual([2, 2])
  expect(beside({ rooms: { classroom: 16 }, shape: 'T', seed: 2 })).toEqual([2])
  // Who counts them gets so many.
  expect(beside({ rooms: { classroom: 24, toilets: 4 }, shape: 'comb', seed: 4 })).toEqual([2, 1, 1])
  expect(beside({ rooms: { classroom: 16, toilets: 2 }, shape: 'U', seed: 2 })).toEqual([1, 1])
  expect(beside({ rooms: { classroom: 16, toilets: 3, store: 3 }, shape: 'U', seed: 2 })).toEqual([2, 1])
})

test('the doors as a graph say what a walk through the house says', () => {
  // growCorridors asks the graph for every plan it tries. The walk takes half a second in a house this large: here it is the proof.
  const ids = (rooms: Room[]) => rooms.map(({ id }) => id)
  const without = (house: House, ...doors: string[]): House => {
    const copy = structuredClone(house)
    for (const wall of copy.floors[0]!.walls) wall.openings = wall.openings.filter(({ id }) => !doors.includes(id))
    return copy
  }
  const u = growCorridors({ rooms: { classroom: 16 }, shape: 'U', seed: 2 }).house!
  const comb = growCorridors({ rooms: { classroom: 24, gym: 2 }, shape: 'comb', seed: 4 }).house!
  for (const house of [growCorridors({ ...school, seed: 1 }).house!, u, comb]) {
    expect(shutRooms(house, 'front-door')).toEqual([])
    expect(behindNoDoor(house.floors[0]!, 'front-door')).toEqual([])
  }
  const shut = without(u, 'classroom-7-door', 'toilets-door', 'gym-door')
  expect(ids(shutRooms(shut, 'front-door'))).toEqual(['toilets', 'classroom-7', 'gym'])
  expect(ids(behindNoDoor(shut.floors[0]!, 'front-door'))).toEqual(['toilets', 'classroom-7', 'gym'])
  // The walk goes around the house and in at the exit of a wing. That is no way through a school, and the graph has none.
  const cut = without(u, 'corridor-3-door')
  expect(ids(shutRooms(cut, 'front-door'))).toEqual([])
  expect(ids(behindNoDoor(cut.floors[0]!, 'front-door'))).toEqual(['corridor-3', 'classroom-13', 'classroom-14', 'classroom-15', 'classroom-16']) // prettier-ignore
}, 30_000)

test('the street on another side turns the whole school', () => {
  const south = growCorridors({ ...school, seed: 2 }).house!
  const east = quiet({ ...school, seed: 2, street: 'east' })
  const size = (house: House) => {
    const [w, s, e, n] = bounds(house.floors[0]!.rooms.flatMap((room) => room.outline))
    return [Math.round((e - w) * 100), Math.round((n - s) * 100)]
  }
  expect(size(east)).toEqual(size(south).reverse())
  const wall = east.floors[0]!.walls.find((one) => one.openings.some(({ id }) => id === 'front-door'))!
  const [, , right] = bounds(east.floors[0]!.rooms.flatMap((room) => room.outline))
  expect([wall.from[0], wall.to[0]]).toEqual([right, right])
})

test('what does not fit is refused with what would', () => {
  expect(messages({ ...school, size: [50, 40] })).toEqual([
    'size: these rooms need 62.4 by 41.8 m as an L, or 62.4 by 41.8 m as a T, or 77.6 by 19 m as a bar, or 53.2 by 47.2 m as a U, and size is 50 by 40: give more room, or ask for fewer rooms',
  ])
  expect(messages({ ...school, size: [80, 20], shape: 'T' })).toEqual([
    'size: these rooms need 70 by 34.2 m as a T, and size is 80 by 20: choose shape: "bar", give more room, or ask for fewer rooms',
  ])
  expect(messages({ rooms: { gym: 3 }, shape: 'L' })).toEqual([
    'rooms: 3 halls each need the end of a corridor, and an L has 2: ask for 2 at most, or choose shape: "T"',
  ])
  expect(messages({ rooms: { classroom: 2 }, shape: 'comb' })).toEqual([
    'shape: too few rooms for a comb, most of its rows would be storerooms: ask for more rooms, or leave out shape',
  ])
  expect(messages({ rooms: { lab: 2 } })).toEqual([
    'rooms: a school has no "lab": choose from library, classroom, gym, office, entrance, staff, toilets, store',
  ])
  expect(messages({ rooms: { classroom: 1.5 } })).toEqual(['rooms: classroom needs a whole number from 0 to 60'])
  expect(messages({ kind: 'castle' } as unknown as CorridorWishes)).toEqual(['kind: choose school'])
  // null is no way to leave a field out.
  const odd = (wishes: object) => messages(wishes as CorridorWishes)
  for (const rooms of [null, [], 5])
    expect(odd({ rooms })).toEqual(['rooms: give how many of which, such as { classroom: 12, gym: 1 }'])
  expect(odd({ kind: null })).toEqual(['kind: choose school'])
  expect(odd({ shape: null })).toEqual(['shape: choose bar, L, T, U, comb'])
  expect(odd({ street: null })).toEqual(['street: choose south, east, north, west'])
  expect(odd({ seed: null })).toEqual(['seed: give a whole number from 0'])
  expect(odd({ size: null })).toEqual(['size: give [along the street, back from it] in metres, each 10 to 500'])
  expect(odd({ rooms: { classroom: null } })).toEqual(['rooms: classroom needs a whole number from 0 to 60'])
  const { house, problems } = growCorridors({ rooms: { gym: 3 }, shape: 'L' })
  expect(house).toBeUndefined()
  expect(problems[0]).toMatchObject({ severity: 'error', field: 'rooms', path: ['rooms'] })
})

test('the room that is free fits, and a small school is one bar', () => {
  const wide = quiet({ ...school, size: [80, 20] })
  expect(corridors(wide)).toHaveLength(1)
  const { house, problems } = growCorridors({ rooms: { classroom: 2, library: 0, gym: 0 } })
  expect(corridors(house!)).toHaveLength(1)
  expect(problems.map(({ severity, message }) => [severity, message])).toEqual([
    [
      'warning',
      '3 storerooms nobody asked for fill what the rows had left: ask for more rooms, or choose another shape',
    ],
  ])
})

test('a storeroom beside the toilets where a wing leaves is usual, more of them get a warning', () => {
  const said = (wishes: CorridorWishes) => {
    const { house, problems } = growCorridors(wishes)
    return [count(house!, 'store'), ...problems.map(({ message }) => message.split(' fill')[0])]
  }
  // Eight classrooms fill the rows of a T: the two storerooms lie in the dark, one on each side of the wing.
  expect(said({ shape: 'T', rooms: { classroom: 8, library: 0 } })).toEqual([2])
  expect(said({ shape: 'T', rooms: { classroom: 8, library: 0, toilets: 0 } })).toEqual([
    4,
    '2 storerooms nobody asked for',
  ])
  expect(said({ shape: 'T', rooms: { classroom: 7, library: 0, toilets: 1 } })).toEqual([
    5,
    '3 storerooms nobody asked for',
  ])
  // Who asks for them is not told about them.
  expect(said({ shape: 'T', rooms: { classroom: 8, library: 0, toilets: 0, store: 4 } })).toEqual([4])
})

test('more bays than the rooms need where fewer do not fit: longer wings and a shorter bar', () => {
  // Seven bays a side take fifteen classrooms as a U, with three of them between the wings: 60.8 m. Eight fit, with two.
  const u = quiet({ shape: 'U', rooms: { classroom: 15, gym: 0 }, size: [54, 42] })
  expect(sizeOf(u)).toEqual([53.2, 41.8])
  expect(count(u, 'classroom')).toBe(15)
  expect(messages({ shape: 'U', rooms: { classroom: 15, gym: 0 }, size: [54, 40] })).toEqual([
    'size: these rooms need 60.8 by 34.2 m as a U, and size is 54 by 40: give more room, or ask for fewer rooms',
  ])
  // Where the smallest fit, they are built: nothing grows because it may.
  expect(sizeOf(quiet({ shape: 'U', rooms: { classroom: 15, gym: 0 }, size: [80, 42] }))).toEqual([60.8, 34.2])
})

test('a storeroom somebody asks for takes no place from a larger room', () => {
  // Beside the toilets it would leave the library no row, and the school would be a bay longer.
  const bar = quiet({ shape: 'bar', rooms: { classroom: 1, store: 1, gym: 0 }, size: [27, 20] })
  expect(sizeOf(bar)).toEqual([26.6, 19])
  expect([count(bar, 'library'), count(bar, 'classroom')]).toEqual([1, 1])
  expect(sizeOf(quiet({ shape: 'bar', rooms: { classroom: 1, gym: 0 }, size: [27, 20] }))).toEqual([26.6, 19])
})

test('a shape is only advised when it is built', () => {
  // An L would fit the room there is and be half storerooms.
  expect(messages({ shape: 'bar', rooms: { classroom: 5, library: 0 }, size: [35, 48] })).toEqual([
    'size: these rooms need 47.2 by 19 m as a bar, and size is 35 by 48: give more room, or ask for fewer rooms',
  ])
  expect(messages({ shape: 'L', rooms: { classroom: 5, library: 0 }, size: [35, 48] })).toEqual([
    'shape: too few rooms for an L, most of its rows would be storerooms: ask for more rooms',
  ])
  // A bar of sixty classrooms is too long, an L is not.
  expect(messages({ shape: 'bar', rooms: { classroom: 60 } })).toEqual([
    'rooms: too many rooms for a bar, it would be 260 m long and no side may be longer than 200 m: choose shape: "L", or ask for fewer',
  ])
  expect(sizeOf(growCorridors({ shape: 'L', rooms: { classroom: 60 } }).house!)).toEqual([193.8, 92.8])
  expect(messages({ rooms: { classroom: 60, library: 60, staff: 60 } })).toEqual([
    'rooms: too many rooms for one storey, no side may be longer than 200 m: ask for fewer',
  ])
  // Three halls need a T or a comb, and nothing else is there to fill one.
  expect(messages({ rooms: { classroom: 0, gym: 3 } })).toEqual([
    'rooms: 3 halls need a T or a comb, and there are too few rooms for one, most of its rows would be storerooms: ask for more rooms, or for fewer halls',
  ])
  expect(messages({ rooms: { classroom: 0, gym: 3 }, shape: 'L' })).toEqual([
    'rooms: 3 halls each need the end of a corridor, and an L has 2: ask for 2 at most',
  ])
})

test('odd wishes get a house or an error, and what an error advises is built', () => {
  const lists: Record<string, number>[] = [
    { classroom: 0 },
    { classroom: 0, gym: 3 },
    { classroom: 0, library: 0, gym: 2, office: 0, staff: 0, toilets: 0 },
    { classroom: 0, library: 0, gym: 0, office: 0, staff: 0, toilets: 0, store: 9 },
    { classroom: 1, library: 0, gym: 0, office: 0, staff: 0, toilets: 0 },
    { classroom: 1, store: 1, gym: 0 },
    { classroom: 5, library: 0 },
    { classroom: 3, library: 4, gym: 4 },
    { classroom: 8, library: 0, toilets: 9, office: 5 },
    { classroom: 15, gym: 0 },
    { classroom: 28, gym: 3, staff: 3 },
  ]
  const sizes: (CorridorWishes['size'] | undefined)[] = [undefined, [10, 10], [35, 48], [54, 42], [120, 30], [500, 500]]
  const shapes = [undefined, ...Object.keys(SHAPES)] as CorridorWishes['shape'][]
  const streets = ['south', 'east', 'north', 'west'] as const
  const all: CorridorWishes[] = [{ rooms: { classroom: 60, toilets: 60 } }, { rooms: { classroom: 60 }, shape: 'bar' }]
  for (const [i, rooms] of lists.entries())
    for (const [j, shape] of shapes.entries())
      for (const [k, size] of sizes.entries())
        all.push({
          rooms,
          seed: i + j + k,
          street: streets[(i + j + k) % 4]!,
          ...(shape && { shape }),
          ...(size && { size }),
        })
  expect(all.length).toBeGreaterThan(300)
  let [houses, advised] = [0, 0]
  for (const wishes of all) {
    const { house, problems } = growCorridors(wishes)
    const errors = problems.filter(({ severity }) => severity === 'error')
    expect(house ? errors.length : 1, JSON.stringify(wishes)).toBe(house ? 0 : errors.length)
    if (house) houses++
    const [, shape] = /choose shape: "(\w+)"/.exec(errors[0]?.message ?? '') ?? []
    const { shape: _, ...free } = wishes
    const other = shape ? { ...wishes, shape } : errors[0]?.message.includes('leave out shape') ? free : undefined
    if (!other) continue
    advised++
    expect(growCorridors(other as CorridorWishes).house, JSON.stringify(wishes)).toBeDefined()
  }
  expect(houses).toBeGreaterThan(60)
  expect(advised).toBeGreaterThan(20)
}, 60_000)

test('its rooms have German names, too', () => {
  const german = inGerman(growCorridors({ rooms: { classroom: 2, library: 0, gym: 1 } }).house!)
  expect(german.name).toBe('Schule')
  expect(german.floors[0]!.rooms.map(({ name }) => name).sort()).toEqual(
    'Abstellraum Abstellraum Abstellraum Büro Eingangshalle Flur Klassenzimmer Klassenzimmer Lehrerzimmer Toiletten Toiletten Turnhalle'.split(
      ' ',
    ),
  )
})

test('a host that fills it furnishes the classroom, and no hall for sports with running machines', async () => {
  const { house } = growCorridors({ rooms: { classroom: 1, library: 0, office: 0, staff: 0 }, shape: 'bar' })
  const { house: furnished } = await fillProps(house!, {})
  const things = (room: string) => furnished.objects.filter(({ id }) => id.startsWith(room + '.'))
  expect(things('classroom').filter(({ id }) => /\.desk-\d+$/.test(id)).length).toBeGreaterThanOrEqual(10)
  expect(things('classroom').some(({ id }) => id === 'classroom.board')).toBe(true)
  expect(furnished.floors[0]!.rooms.find(({ id }) => id === 'gym')!.from).toBeUndefined()
  expect(things('gym')).toEqual([])
  expect(things('toilets')).toEqual([])
}, 60_000)
