import { expect, test } from 'bun:test'
import { openingRooms } from '../src/house/place'
import { inGerman } from '../src/de'
import { shutRooms } from '../src/house/route'
import { bounds, checkHouse, fillProps, findWay, growCorridors, type House, type Opening, type Room } from '../src'
import { CORRIDOR_BUILDINGS, CORRIDOR_SHAPES, type CorridorWishes, growCorridors as fromScenery } from '../src/scenery'
import { framesOf, skeletonOf } from '../src/scenery/corridors/skeleton'

const school: CorridorWishes = { kind: 'school', rooms: { classroom: 12, gym: 1 } }
const kindOf = ({ id }: Room) => id.replace(/-\d+$/, '')
const corridors = (house: House) => house.floors[0]!.rooms.filter((room) => kindOf(room) === 'corridor')
const messages = (wishes: CorridorWishes) => growCorridors(wishes).problems.map(({ message }) => message)

/** Each opening with the rooms on its two sides. */
function openings(house: House): { opening: Opening; rooms: (Room | undefined)[]; outer: boolean }[] {
  const floor = house.floors[0]!
  return floor.walls.flatMap((wall) =>
    wall.openings.map((opening) => ({ opening, rooms: openingRooms(floor, wall, opening), outer: wall.exterior })),
  )
}

/** A building nothing is wrong with: every room has a door onto its corridor, light where people stay, and a way from the street. */
function quiet(wishes: CorridorWishes): House {
  const { house, problems } = growCorridors(wishes)
  expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
  expect(checkHouse(house)).toEqual([])
  expect(shutRooms(house!, 'front-door')).toEqual([])
  const all = openings(house!)
  const lanes = corridors(house!)
  const table = CORRIDOR_BUILDINGS.school.rooms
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
    expect(rooms.filter((room) => room.from === 'gym')).toHaveLength(1)
    // A bar and a wing: two corridors, and an outline of six or eight straight walls.
    expect(corridors(house)).toHaveLength(2)
    expect([6, 8]).toContain(house.floors[0]!.walls.filter((wall) => wall.exterior).length)
    // The gym is a hall across the end of a corridor, as wide as the rooms and the corridor together.
    const [w, s, e, n] = bounds(rooms.find((room) => room.id === 'gym')!.outline)
    expect([e - w, n - s].map((side) => Math.round(side * 10) / 10).sort()).toEqual([13, 19])
    const way = findWay(house, 'front-door', 'gym')
    expect('why' in way ? way.why : way.doors.at(-1)?.id).toBe('gym-door')
    // No gaps and nothing ragged: the rooms cover exactly what the roofs cover.
    const area = (list: number[][]) => list.reduce((sum, [a, b, c, d]) => sum + (c! - a!) * (d! - b!), 0)
    const covered = area(rooms.map((room) => bounds(room.outline)))
    const roofed = area(house.roofs.map(({ rect: [a, b, c, d] }) => [a + 0.18, b + 0.18, c - 0.18, d - 0.18]))
    expect(Math.abs(covered - roofed)).toBeLessThan(0.5)
  }, 30_000)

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
  expect(fromScenery({ ...school, seed: 3 }).house).toEqual(houses[2]!)
}, 60_000)

test('from the front door into every room', () => {
  const house = grown.get(1) ?? growCorridors({ ...school, seed: 1 }).house!
  for (const room of house.floors[0]!.rooms) {
    const way = findWay(house, 'front-door', room.id)
    expect('why' in way ? way.why : '', room.id).toBe('')
  }
}, 180_000)

test('the skeleton is data before there are rooms', () => {
  const building = CORRIDOR_BUILDINGS.school
  expect(Object.keys(CORRIDOR_SHAPES)).toEqual(['bar', 'L', 'T', 'U', 'comb'])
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
  expect(comb.floors[0]!.rooms.filter((room) => room.from === 'gym')).toHaveLength(2)
}, 60_000)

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
}, 30_000)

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
}, 30_000)

test('its rooms have German names, too', () => {
  const german = inGerman(growCorridors({ rooms: { classroom: 2, library: 0, gym: 1 } }).house!)
  expect(german.name).toBe('Schule')
  expect(german.floors[0]!.rooms.map(({ name }) => name).sort()).toEqual(
    'Abstellraum Abstellraum Abstellraum Büro Eingangshalle Flur Klassenzimmer Klassenzimmer Lehrerzimmer Toiletten Toiletten Turnhalle'.split(
      ' ',
    ),
  )
})

test('a host that fills it furnishes the classroom and the gym', async () => {
  const { house } = growCorridors({ rooms: { classroom: 1, library: 0, office: 0, staff: 0 }, shape: 'bar' })
  const { house: furnished } = await fillProps(house!, {})
  const things = (room: string) => furnished.objects.filter(({ id }) => id.startsWith(room + '.'))
  expect(things('classroom').filter(({ id }) => /\.desk-\d+$/.test(id)).length).toBeGreaterThanOrEqual(10)
  expect(things('classroom').some(({ id }) => id === 'classroom.board')).toBe(true)
  expect(things('gym').length).toBeGreaterThanOrEqual(20)
  expect(things('toilets')).toEqual([])
}, 60_000)
