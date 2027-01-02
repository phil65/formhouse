import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  applyOps,
  bench,
  type Changes,
  checkHouse,
  checkRoom,
  editWithProps,
  type Files,
  filesOf,
  fillProps,
  freezeHouse,
  type House,
  type HouseObject,
  HouseStore,
  type Look,
  type Opening,
  type P2,
  packHouse,
  restyleObject,
  objectSize,
  type Props,
  type Room,
  settleRooms,
  STANDARD_ROOMS,
  standardRooms,
  validateHouse,
} from '../src/index'
import { blankHouse } from '../src/house/blank'
import { footprint, roomFaces } from '../src/house/place'
import { eyesAt } from '../src/house/eyes'
import { liftOf } from '../src/house/rests'
import { createTools } from '../src/agent/tools'
import { clearOutline, pointInPolygon } from '../src/house/plan'
import { doorsOf, isInTheWay, Ways } from '../src/house/ways'
import { roomAreas } from '../src/props/room-areas'
import { roomGrid } from '../src/props/room-grid'
import { whereOf } from '../src/props/furnish'

type Hole = [wall: number, type: 'door' | 'window', at: number, width: number]
const box = (w: number, d: number): P2[] => [[0, 0], [w, 0], [w, d], [0, d]] // prettier-ignore
/** Walls from the south, against the clock. */
const SHAPES: Record<string, [P2[], Hole[]]> = {
  small: [box(3.4, 3.2), [[0, 'door', 0.6, 0.9], [2, 'window', 1.7, 1.4]]],
  usual: [box(5, 4.2), [[3, 'door', 0.7, 0.9], [2, 'window', 1.6, 1.4], [2, 'window', 3.6, 1.4]]],
  large: [box(8.4, 5.4), [[0, 'door', 1.2, 0.9], [2, 'window', 2, 1.8], [2, 'window', 6, 1.8], [1, 'window', 2.7, 1.6]]],
  narrow: [box(6.4, 2.7), [[3, 'door', 1.3, 0.9], [1, 'window', 1.35, 1.4]]],
  ell: [
    [[0, 0], [7, 0], [7, 3.4], [3.8, 3.4], [3.8, 6.4], [0, 6.4]],
    [[0, 'door', 0.8, 0.9], [0, 'window', 4.6, 1.6], [4, 'window', 1.9, 1.6], [5, 'window', 3, 1.2]],
  ],
  'two doors': [box(5.4, 4.4), [[3, 'door', 2.2, 0.9], [1, 'door', 2.2, 0.9], [2, 'door', 4.6, 0.9], [0, 'window', 2.7, 1.6]]],
  'many windows': [
    box(5.6, 4.6),
    [[2, 'door', 0.7, 0.9], [0, 'window', 1.4, 1.6], [0, 'window', 4.2, 1.6], [1, 'window', 1.2, 1.5], [1, 'window', 3.3, 1.5], [3, 'window', 2.3, 2]],
  ],
} // prettier-ignore

/** A house of one room. */
function houseOf(shape: string, room: Partial<Room>, more: Partial<House> = {}): House {
  const [outline, holes] = SHAPES[shape]!
  const openings = (wall: number): Opening[] =>
    holes.flatMap(([on, type, at, width], i) => {
      const [sill, height] = type === 'door' ? [0, 2.05] : [0.9, 1.3]
      return on === wall ? [{ id: `${type}-${i}`, type, at, width, sill, height }] : []
    })
  const walls = outline.map((from, i) => {
    const to = outline[(i + 1) % outline.length]!
    return { id: `w${i}`, from, to, thickness: 0.2, exterior: true, surface: 'plaster', openings: openings(i) }
  })
  const rooms = [{ id: 'living', name: 'Living room', outline, floor: 'planks', walls: '#ffffff', ...room }]
  return { ...bench(), floors: [{ id: 'ground', name: 'Ground', height: 2.6, walls, rooms }], ...more }
}
const messages = (all: { message: string }[]) => all.map(({ message }) => message)
/** All that is wrong with a house that names files, as an app would tell it. */
const wrongWith = async (house: House, files: Files = {}) => {
  const { problems, of } = await fillProps(house, files)
  return [...new Set(messages([...problems, ...checkHouse(house, { files, props: of })]))]
}
const namesIn = ({ objects }: House, room = 'living') =>
  objects.flatMap(({ id }) => (id.startsWith(`${room}.`) ? [id.slice(room.length + 1)] : []))

const MAIN: Record<string, string[]> = {
  living: ['sofa', 'coffeetable'],
  bedroom: ['bed', 'wardrobe'],
  dining: ['table', 'chair-1', 'chair-2'],
  study: ['desk', 'chair', 'shelf'],
  children: ['bed', 'desk', 'chair', 'toys', 'wardrobe'],
  kitchen: ['units', 'stove', 'fridge'],
  bath: ['basin', 'toilet'],
  closet: ['shelf'],
  cafe: ['counter', 'table', 'table-chair-1'],
  tavern: ['bar', 'table', 'table-front'],
  shop: ['counter', 'shelf-1'],
  workshop: ['bench', 'bench-tools'],
  library: ['shelf', 'table', 'table-chair-1', 'table-lamp'],
  classroom: ['board', 'teacher'],
  office: ['desk', 'desk-screen', 'desk-chair'],
  hotelroom: ['bed', 'bed-left-lamp'],
  gym: ['weights', 'runner'],
  gallery: ['picture', 'sculpture'],
}

const seats = ['bench', 'chair', 'barberchair', 'stool', 'armchair', 'taskchair', 'schooldesk', 'sofa', 'treadmill']
const trades = ['shop', 'barber', 'laundry', 'pharmacy', 'tailor']
const publicRooms = ['cafe', 'tavern', 'workshop', 'library', 'office', 'classroom', 'hotelroom', 'gallery', 'gym']

describe('the standard rooms', () => {
  // Saved houses have changes to these things by their names: with other ones, what somebody took away is back.
  test.each([
    ['study', ['armchair', 'floorlamp']],
    ['dining', ['low-table', 'armchair-left', 'armchair-right', 'low-rug']],
  ] as const)(
    '%s: what stands beside the main group keeps its names, and stays away once it is taken away',
    async (from, names) => {
      const big = (changes: Room['changes'] = {}) =>
        fillProps(houseOf('large', { from, seed: 1, options: { full: 1 }, changes }), {})
      expect(namesIn((await big()).house)).toEqual(expect.arrayContaining([...names]))
      const without = await big(Object.fromEntries(names.map((name) => [name, 'none'])))
      expect(namesIn(without.house).filter((name) => (names as readonly string[]).includes(name))).toEqual([])
      expect(without.problems).toEqual([])
    },
  )

  test('are listed with a line each, their options and their text', async () => {
    for (const name of Object.keys(MAIN)) expect(STANDARD_ROOMS[name]).toBeDefined()
    for (const { name, about, options, text } of await standardRooms()) {
      expect(about).toBe(STANDARD_ROOMS[name]!)
      expect(Object.keys(options.properties)).toContain('full')
      expect(text).toContain('export default function')
    }
  })

  // A newer kind comes last, so that the others keep their seeds.
  const kinds = [...Object.keys(STANDARD_ROOMS).filter((name) => name !== 'closet'), 'closet']
  describe.each(kinds.map((from, i) => [from, i] as const))('%s', (from, i) => {
    /** Many rooms have the same pieces: they are only made once. */
    let before: Props | undefined
    // Each kind and each shape has both seeds, a kind in a shape one of them.
    test.each(Object.keys(SHAPES).map((shape, j) => [shape, 1 + ((i + j) % 2)] as const))(
      '%s: the main things are there, no fault, and one gets everywhere',
      async (shape, seed) => {
        const house = houseOf(shape, { from, seed })
        expect(validateHouse(house)).toEqual([])
        before = await fillProps(house, {}, { before })
        const { house: full, problems, of } = before
        expect(messages([...problems, ...checkHouse(house, { files: {}, props: of })])).toEqual([])
        const names = namesIn(full)
        expect(names.length).toBeGreaterThan(0)
        if (MAIN[from]) expect(names).toEqual(expect.arrayContaining(MAIN[from]))
        if (from === 'classroom') expect(full.objects.some((o) => o.from === 'schooldesk')).toBe(true)
        expect(names.length).toBe(full.objects.length)

        const [floor] = full.floors
        const [room] = floor!.rooms
        const outline = clearOutline(floor!, room!)
        for (const object of full.objects)
          expect([object.id, footprint(object, -0.04).every((p) => pointInPolygon(p, outline))]).toEqual([
            object.id,
            true,
          ])
        // Put there one after the other, none shuts a door or something large off.
        const ways = new Ways(floor!, room!)
        const access = new Map<string, 'seat' | 'counter'>()
        const there: HouseObject[] = []
        for (const object of full.objects) {
          if (object.from === 'counter' || object.id === 'living.teacher') access.set(object.id, 'counter')
          if ((trades.includes(from) || publicRooms.includes(from)) && seats.includes(object.from ?? ''))
            access.set(object.id, 'seat')
          expect(object).not.toHaveProperty('access')
          expect([object.id, ways.leaves([...there], object, access)]).toEqual([object.id, true])
          there.push(object)
        }
        for (const { at, opening, face } of doorsOf(floor!, roomFaces(floor!, room!))) {
          const before: P2 = [at[0] + face.out[0] * 0.5, at[1] + face.out[1] * 0.5]
          for (const object of full.objects.filter((one) => isInTheWay(full, one)))
            expect([opening.id, object.id, pointInPolygon(before, footprint(object))]).toEqual([
              opening.id,
              object.id,
              false,
            ])
        }
      },
    )
  })

  test.each([
    ['bread', 'cakecase'],
    ['books', 'armchair'],
    ['flowers', 'flowersteps'],
    ['groceries', 'scales'],
    ['records', 'recordplayer'],
    ['hardware', 'tools'],
    ['lamps', 'pendant'],
  ] as const)('a shop selling %s puts its goods in the window and has a %s', async (goods, fixture) => {
    const { house, problems } = await fillProps(houseOf('large', { from: 'shop', options: { goods }, seed: 3 }), {})
    expect(problems).toEqual([])
    expect(one(house, 'window')?.options).toMatchObject({ goods })
    expect(house.objects.some((o) => o.from === fixture)).toBe(true)
    expect(house.objects.some((o) => o.id.includes('island-') && o.options?.goods === goods)).toBe(true)
  })

  test.each([
    ['barber', ['washstand', 'barberchair', 'bench']],
    ['laundry', ['coinwasher', 'table', 'linen', 'bench']],
    ['pharmacy', ['apothecary', 'counter', 'scales']],
    ['tailor', ['sewingmachine', 'clothrack', 'dressform', 'fittingbooth']],
    ['bakehouse', ['deckoven', 'display', 'dishes']],
    ['galley', ['rangehood', 'counter', 'dishes', 'kitchenrun']],
    ['stock', ['crates', 'cubes', 'trolley']],
  ] as const)('%s keeps a way from the street to the yard', async (kind, fixtures) => {
    const back = ['stock', 'galley', 'bakehouse'].includes(kind)
    const shop = houseOf('usual', back ? { from: 'backroom', options: { serves: kind } } : { from: kind })
    const floor = shop.floors[0]!
    const outline = box(5.2, 9.2)
    floor.rooms[0]!.outline = outline
    for (const [i, wall] of floor.walls.entries()) {
      wall.from = outline[i]!
      wall.to = outline[(i + 1) % 4]!
      wall.openings = i % 2 ? [] : [{ id: 'door-' + i, type: 'door', at: 0.75, width: 0.9, sill: 0, height: 2.05 }]
    }
    if (!back)
      floor.walls[0]!.openings.push({ id: 'shopfront', type: 'window', at: 3.15, width: 3.1, sill: 0.56, height: 1.75 })
    const { house, problems, of } = await fillProps(shop, {})
    expect(messages([...problems, ...checkHouse(shop, { files: {}, props: of })])).toEqual([])
    expect(house.objects.map((o) => o.from)).toEqual(expect.arrayContaining([...fixtures]))
    const ways = new Ways(floor, floor.rooms[0]!)
    const placed: HouseObject[] = []
    for (const object of house.objects) {
      expect(ways.leaves([...placed], object)).toBe(true)
      placed.push(object)
    }
  })

  test.each([
    ['wood', 'pillar'],
    ['smith', 'anvil'],
    ['potter', 'wet clay'],
    ['bicycle', 'wheel'],
  ])('a %s workshop has the tools of the trade', async (trade, part) => {
    const { house, problems } = await fillProps(houseOf('usual', { from: 'workshop', options: { trade }, seed: 1 }), {})
    expect(problems).toEqual([])
    expect(one(house, 'bench')?.parts?.map((p) => p.name)).toContain(part)
    expect(one(house, 'bench-tools')?.lift).toBeGreaterThan(1)
  })

  test('a counter needs a way behind it and a view of the entrance', () => {
    const [floor] = houseOf('small', {}).floors
    const ways = new Ways(floor!, floor!.rooms[0]!)
    const desk: HouseObject = {
      id: 'desk',
      floor: 'ground',
      type: 'box',
      size: [1.2, 0.6, 1],
      position: [1.7, 2],
      rotation: 0,
    }
    const access = new Map([['desk', 'counter'] as const])
    expect(ways.leaves([], desk, access)).toBe(true)
    expect(ways.leaves([], { ...desk, rotation: 180 }, access)).toBe(false)
    expect(ways.leaves([], { ...desk, position: [1.7, 2.77] }, access)).toBe(false)
    const screen: HouseObject = { ...desk, id: 'screen', position: [1.2, 1.1], size: [0.6, 0.2, 2] }
    expect(ways.leaves([desk], screen, access)).toBe(false)
    expect(ways.leaves([desk], { ...screen, lift: 1.4, size: [0.6, 0.2, 0.4] }, access)).toBe(false)
  })

  test.each(['cafe', 'tavern'])('%s keeps tables in every quarter of a hall', async (from) => {
    const hall = houseOf('usual', { from, seed: 4 })
    const floor = hall.floors[0]!
    const outline = box(12, 18)
    floor.rooms[0]!.outline = outline
    for (const [i, wall] of floor.walls.entries()) {
      wall.from = outline[i]!
      wall.to = outline[(i + 1) % 4]!
    }
    const { house, problems } = await fillProps(hall, {})
    expect(problems).toEqual([])
    const tables = house.objects.filter((o) => o.from === 'table')
    expect(new Set(tables.map(({ position: [x, y] }) => String(x > 6) + String(y > 9))).size).toBe(4)
    expect(tables.length).toBeGreaterThan(10)
    expect(new Set(tables.map((o) => o.rotation % 180)).size).toBe(2)
    expect(new Set(tables.map((o) => o.options?.width)).size).toBeGreaterThan(1)
    const kinds = house.objects.map((o) => o.from)
    expect(kinds).toEqual(
      expect.arrayContaining(
        from === 'cafe'
          ? ['sofa', 'bench', 'chair', 'stool', 'cubes', 'kitchenrun']
          : ['hearth', 'barrel', 'bench', 'stool'],
      ),
    )
    expect(house.objects.find((o) => o.from === 'counter')!.options!.width).toBeGreaterThan(4)
    expect(house.objects.length).toBeLessThanOrEqual(80)
  })

  test('areas face the entry, prefer the windows and keep a central aisle', () => {
    const house = houseOf('large', {})
    const floor = house.floors[0]!
    const where = whereOf(house, floor, floor.rooms[0]!)
    const strips = { front: 1.5, back: 2, side: 1, aisle: 1, group: 1 }
    const { front, back, edges, middle } = roomAreas(where, strips)
    expect(front.place.against).toBe('west')
    expect(back.place.against).toBe('east')
    expect(edges[0]!.place.against).toBe('north')
    expect(middle[1]![1] - middle[0]![3]).toBeCloseTo(1)
    expect(middle[0]![0]).toBeCloseTo(front.rect[2])
    expect(middle[0]![2]).toBeCloseTo(back.rect[0])
    expect(roomAreas(where, { ...strips, group: 4 }).edges).toHaveLength(0)
    expect(() => roomAreas(where, { ...strips, side: -1 })).toThrow()
  })

  test('a grid turns groups and spreads a limited number over both arms of an L', () => {
    const rects = [
      [0, 0, 4, 8],
      [4, 0, 10, 3],
    ]
    const cells = roomGrid(rects, { width: 2, depth: 4, turn: 90, forward: 0.25 })
    expect(cells[0]).toMatchObject({ columns: 4, rows: 1, place: { within: [0.25, 0, 4.25, 2], turn: 90 } })
    const sparse = roomGrid(rects, { width: 1, depth: 1, limit: 4 })
    expect(sparse.length).toBeLessThanOrEqual(4)
    expect(sparse.map((c) => c.zone)).toEqual(expect.arrayContaining([0, 1]))
    expect(() => roomGrid(rects, { width: 1, depth: 1, limit: 1 })).toThrow()
  })

  test('children work in groups', async () => {
    const school = await fillProps(houseOf('large', { from: 'classroom', options: { age: 'primary' } }), {})
    expect(school.problems).toEqual([])
    expect(school.house.objects.some((o) => o.id.endsWith('-partner'))).toBe(true)
  })

  test('a dormitory has several reading lights', async () => {
    const dorm = await fillProps(houseOf('large', { from: 'hotelroom', options: { beds: 'dormitory' } }), {})
    expect(dorm.problems).toEqual([])
    expect(dorm.house.objects.filter((o) => o.from === 'bed').length).toBeGreaterThan(1)
    expect(dorm.house.objects.filter((o) => o.from === 'tablelamp').length).toBeGreaterThan(1)
  })

  test('a large room and an L are used in all their parts', async () => {
    for (const from of ['living', 'dining'])
      for (const shape of ['large', 'ell']) {
        const { house } = await fillProps(houseOf(shape, { from, seed: 5 }), {})
        const east = house.objects.filter(({ position: [x] }) => x > 4).length
        expect([from, shape, east > 1, house.objects.length - east > 1]).toEqual([from, shape, true, true])
      }
  })

  test('in one with three parts each gets something else, and a large bedroom its bench', async () => {
    const outline: P2[] = [[0, 0], [12, 0], [12, 4], [8, 4], [8, 8], [4, 8], [4, 4], [0, 4]] // prettier-ignore
    const house = houseOf('usual', { from: 'living', outline })
    const [wall] = house.floors[0]!.walls
    const walls = outline.map((from, i) => {
      const to = outline[(i + 1) % outline.length]!
      return {
        ...wall!,
        id: `w${i}`,
        from,
        to,
        openings: i ? [] : [{ ...houseOf('small', {}).floors[0]!.walls[0]!.openings[0]! }],
      }
    })
    house.floors[0]!.walls = walls
    for (const seed of [1, 2, 3]) {
      house.floors[0]!.rooms[0]!.seed = seed
      expect(await wrongWith(house)).toEqual([])
    }
    const benches = await Promise.all(
      [1, 2, 3, 4, 5, 6].map(async (seed) => {
        const options = { full: 1, beds: 'double' }
        return namesIn((await fillProps(houseOf('large', { from: 'bedroom', seed, options }), {})).house)
      }),
    )
    expect(benches.some((names) => names.includes('bench'))).toBe(true)
  })

  test('another seed gives another room, the same one the same; so do options', async () => {
    const spots = async (room: Partial<Room>) => {
      const { house } = await fillProps(houseOf('usual', { from: 'living', ...room }), {})
      return JSON.stringify(house.objects.map(({ id, position }) => [id, position]))
    }
    const all = await Promise.all([1, 2, 3, 4].map((seed) => spots({ seed })))
    expect(new Set(all).size).toBeGreaterThan(2)
    expect(await spots({ seed: 1 })).toBe(all[0]!)
    expect(await wrongWith(houseOf('usual', { from: 'living', options: { seats: 99 } }))).toEqual([
      'room "living": the file "living" takes a whole number from 2 to 9 for seats, got 99; without it, it is 4',
    ])
  })
})

const PLAIN = `export const options = { width: { type: 'number', minimum: 1.3, maximum: 3, multipleOf: 0.1, default: 2 } }
export default (where, dice, set) => ({
  things: [
    thing('sofa', { from: 'sofa', options: { width: set.width }, place: { against: 'east' } }),
    thing('table', { from: 'coffeetable', place: { next_to: 'sofa', side: 'front' } }),
    thing('lamp', { from: 'floorlamp', extra: true, place: { next_to: 'sofa', side: 'left' } }),
  ],
  look: { values: { fabric: '#112233', wood: '#445566' } },
})`
const FILES: Files = { 'plain.room.ts': PLAIN }
const plain = (room: Partial<Room> = {}, more?: Partial<House>, shape = 'usual') =>
  houseOf(shape, { from: 'plain.room.ts', ...room }, more)
const one = (house: House, name: string) => house.objects.find(({ id }) => id === `living.${name}`)

describe('the file of a room', () => {
  test('hears its walls, doors and windows, and what is there', async () => {
    const say = `export default (where) => { throw new Error(JSON.stringify(where)) }`
    const seat = { id: 'seat', type: 'armchair', floor: 'ground', position: [1, 1] as P2, rotation: 0 }
    const { problems } = await checkRoom(say, { house: houseOf('ell', {}, { objects: [seat] }), room: 'living' })
    const where = JSON.parse(/{.*}/.exec(problems[0]!.message)![0])
    expect(where).toMatchObject({
      name: 'Living room',
      high: 2.6,
      things: [{ id: 'seat', type: 'armchair', at: [1, 1] }],
    })
    expect(where.doors).toEqual([{ id: 'door-0', type: 'door', width: 0.9, at: [0.8, 0] }])
    expect(where.windows).toHaveLength(3)
    expect(where.zones).toHaveLength(3)
    for (const { rect, walls, corners } of where.zones) {
      expect(rect[2] - rect[0]).toBeGreaterThan(1.7)
      for (const { side, length, free, low, place } of walls) {
        expect(place).toEqual({ against: side, within: rect })
        expect(free <= low && low <= length).toBe(true)
      }
      expect(corners.length % 2).toBe(0)
    }
  })

  test('goes around what somebody has put there, and may name it', async () => {
    const mine = { id: 'mine', type: 'wardrobe', floor: 'ground', position: [4.55, 2.1] as P2, rotation: 270 }
    const { house } = await fillProps(plain({}, { objects: [mine] }), FILES)
    const [free, taken] = [(await fillProps(plain(), FILES)).house, house].map((all) => one(all, 'sofa')?.position)
    expect(free).not.toEqual(taken)
    expect(await wrongWith(plain({}, { objects: [mine] }), FILES)).not.toContainEqual(
      expect.stringContaining('overlaps'),
    )

    const beside = PLAIN.replace("{ against: 'east' }", "{ next_to: 'mine', side: 'front', distance: 1 }")
    expect((await fillProps(plain({}, { objects: [mine] }), { 'plain.room.ts': beside })).problems).toEqual([])
    expect(messages((await fillProps(plain(), { 'plain.room.ts': beside })).problems)[0]).toContain(
      'line 4, thing "sofa": place.next_to: No object or opening "mine"',
    )
  })

  test('says what there was no room for, what matters most first, and takes the arrangement with most in it', async () => {
    const many = (count: number) =>
      `Array.from({ length: ${count} }, (_, i) => thing('bed-' + i, { from: 'bed', place: { against: 'east' } }))`
    const text = `export default () => ({
      arrangements: [${many(5)}, ${many(2)}, [thing('bed', { from: 'bed', place: [{ against: 'west' }, { against: 'east' }] })]],
      things: [thing('plant', { from: 'plant', extra: true, place: { within: [0, 0, 0.3, 0.3] } })],
    })`
    const { house, problems } = await checkRoom(text)
    expect(namesIn(house, 'room')).toEqual(['bed'])
    expect(problems).toEqual([])
    const few = await checkRoom(
      text.replace(/arrangements: .*\n/, `things: ${many(4)},\n`).replace(/things: \[thing.*\n/, ''),
    )
    expect(namesIn(few.house, 'room').length).toBeLessThan(4)
    expect(few.problems).toMatchObject([
      { severity: 'warning', message: expect.stringMatching(/^there was no room for bed-\d/) },
    ])
    const files = { 'plain.room.ts': `export default () => ({ things: ${many(4)} })` }
    expect(await wrongWith(plain(), files)).toContainEqual(
      expect.stringMatching(/^room "living": there was no room for bed-/),
    )
  })

  test('its colors are weaker than any look, and options of a thing are stronger', async () => {
    const color = async (house: House, name = 'sofa') => {
      const { house: full, of } = await fillProps(house, FILES)
      return of(one(full, name)!)!.controls.find((control) => control.name === 'fabric')!.value
    }
    const look = (fabric: string): Look => ({ values: { fabric } })
    expect(await color(plain())).toBe('#112233')
    expect(await color(plain({}, { look: look('#aa0000') }))).toBe('#aa0000')
    expect(await color(plain({ look: look('#00aa00') }, { look: look('#aa0000') }))).toBe('#00aa00')
  })

  test('a look has one of several for its kind, or another that comes along; of its own things, too', async () => {
    const names = async (kinds: Look['kinds'], files = FILES) => {
      const house = houseOf('usual', { from: 'lounge' }, { look: { kinds: { lounge: 'living', ...kinds } } })
      expect(validateHouse(house)).toEqual([])
      const { house: full, problems } = await fillProps(house, files)
      expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
      expect((await settleRooms(house, files)).house.objects.length).toBe(full.objects.length)
      return [filesOf(house)[0]!.name, ...full.objects.map(({ from, name }) => `${from} ${name}`)]
    }
    expect((await names({}))[0]).toBe('living')
    const kinds = { lounge: ['plain.room.ts'], sofa: ['bench', 'bench'], coffeetable: 'desk' }
    const own = ['plain.room.ts', 'sofa Bench', 'coffeetable Desk', 'floorlamp Floor lamp']
    expect(await names(kinds)).toEqual(own)
    // What the room itself says is weaker.
    const text = PLAIN.replace('look: {', "look: { kinds: { sofa: 'armchair', floorlamp: ['vase'] },")
    expect(await names(kinds, { 'plain.room.ts': text })).toEqual([...own.slice(0, 3), 'floorlamp Vase'])
  })

  test.each([
    ["thing('a', { from: 'chair', access: 'side', place: {} })", 'access must be "seat" or "counter"'],
    ["thing('a', { from: 'sofa' })", 'line 1, stopped: thing "a" needs a place'],
    ["thing('a b', { from: 'sofa', place: {} })", 'its name must be letters'],
    ["thing('a', { place: { center: true } })", 'thing "a" needs from'],
    ["thing('a', { from: 'sofa', place: { against: 'up' } })", 'place.against must be one of'],
    ["thing('a', { from: 'sofa', place: { center: true }, color: 'red' })", 'has no field "color"'],
    ["thing('a', { from: 'throne', place: { center: true } })", 'thing "a": the file "throne"'],
    ["part('a', {})", 'part() is for the file of a piece'],
    ['7', 'gives back something that no thing(…) made'],
  ])('%s is told', async (made, message) => {
    const { problems } = await checkRoom(`export default () => ({ things: [${made}] })`)
    expect(messages(problems).join('\n')).toContain(message.replace('line 1, ', ''))
    if (message.startsWith('line 1')) expect(problems[0]!.line).toBe(1)
  })

  test('what is changed after thing(…) counts when it is right, and only what thing(…) made', async () => {
    const forged = `const a = thing('a', { from: 'sofa', place: { center: true } })`
    const after = (change: string) => checkRoom(`export default () => { ${forged}; ${change}; return { things: [a] } }`)
    expect(namesIn((await after("a.from = 'chair'; a.id = 'b'")).house, 'room')).toEqual(['b'])
    for (const [change, message] of [
      ["a.place = { against: 'up' }", 'place.against must be one of'],
      ["a.id = 'b c'", 'its name must be letters'],
    ] as const) {
      const { house, problems } = await after(change)
      expect(namesIn(house, 'room')).toEqual([])
      expect(problems[0]).toMatchObject({ severity: 'error', line: 1, message: expect.stringContaining(message) })
    }
    for (const call of ['0', '1.5', '-1', '2', "'x'"]) {
      const { problems } = await checkRoom(
        `export default () => { ${forged}; return { things: [{ id: 'z', call: ${call}, place: 7 }] } }`,
      )
      expect(messages(problems).join()).toContain('that no thing(…) made')
    }
  })

  test('an arrangement without things is none, however little is left out of it', async () => {
    const bed = (i: number) => `thing('bed-${i}', { from: 'bed', place: { against: 'east' } })`
    const beds = [1, 2, 3, 4].map(bed).join()
    for (const empty of ['[]', '[false]']) {
      const { house } = await checkRoom(`export default () => ({ arrangements: [${empty}, [${beds}], ${empty}] })`)
      expect(namesIn(house, 'room')).toContain('bed-1')
    }
    expect(messages((await checkRoom('export default () => ({ arrangements: [[]] })')).problems)).toEqual([
      expect.stringContaining('makes no things'),
    ])
  })

  test('an arrangement with a missing piece does not beat a valid later one', async () => {
    const text = `export default () => ({ arrangements: [
      [thing('bad', { from: 'missing.prop.ts', place: { center: true } })],
      [thing('good', { from: 'chair', place: { center: true } })],
    ] })`
    const { house, problems } = await checkRoom(text)
    expect(namesIn(house, 'room')).toEqual(['good'])
    // Still told, though it isn't needed: whoever named that file wants to know.
    expect(messages(problems)).toEqual([expect.stringContaining('missing.prop.ts')])
  })

  test('what is wrong with its look is told, and the rest of it counts', async () => {
    const look = (own: string) =>
      checkRoom(PLAIN.replace("fabric: '#112233'", "fabric: '#112233', 'no': { a: {} }").replace('look: {', own))
    const { problems, house } = await look("look: { value: 'x',")
    expect(problems.map(({ severity }) => severity)).toEqual(['warning', 'warning'])
    expect(messages(problems).join()).toMatch(/did you mean "values"\?.*values: no /)
    expect(house.objects.find(({ id }) => id === 'room.sofa')!.look).toMatchObject({ values: { fabric: '#112233' } })
    expect((await look('look: false && {')).problems).toEqual([])
  })

  test('an empty list of places is nowhere: it is left out, and said unless it is extra', async () => {
    const text = (extra: boolean) =>
      `export default () => ({ things: [thing('a', { from: 'sofa', extra: ${extra}, place: [] })] })`
    expect((await checkRoom(text(true))).problems).toEqual([])
    expect(messages((await checkRoom(text(false))).problems)).toEqual(['there was no room for a'])
  })

  test.each(Object.keys(STANDARD_ROOMS))('%s handles slanting walls and a tiny room', async (from) => {
    const outlines: P2[][] = [
      [[0, 0], [3, 0], [0, 3]],
      [[0, 0], [1.2, 0], [1.2, 1.2], [0, 1.2]],
    ] // prettier-ignore
    for (const outline of outlines) {
      const house = houseOf('small', { from, outline })
      house.floors[0]!.walls = outline.map((start, i) => ({
        ...house.floors[0]!.walls[0]!,
        id: `w${i}`,
        from: start,
        to: outline[(i + 1) % outline.length]!,
        openings: [],
      }))
      const { problems } = await fillProps(house, {})
      expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
    }
  })

  describe('of a round room', () => {
    // 3 m of it are straight in the east.
    const [first, ...others] = [-30, 30, 55, 80, 105, 130, 155, 180, 205, 230, 255, 280, 305].map((angle): P2 => {
      return [3 + Math.cos((angle * Math.PI) / 180) * 3, 3 + Math.sin((angle * Math.PI) / 180) * 3]
    })
    const round = (...between: P2[]): House => {
      const outline = [first!, ...between, ...others]
      const house = houseOf('small', { from: 'bedroom', outline })
      house.floors[0]!.walls = outline.map((from, i) => ({
        ...{ ...house.floors[0]!.walls[0]!, id: `w${i}`, from, to: outline[(i + 1) % outline.length]! },
        openings: [],
      }))
      return house
    }

    test('has the bed at the straight side', async () => {
      const { house, problems } = await fillProps(round(), {})
      expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
      const bed = (house as House).objects.find(({ id }) => id.endsWith('.bed'))!
      // With its head in the east.
      expect([bed.rotation, bed.position[0] > 4]).toEqual([270, true])
    })

    test('knows a straight side also where two walls make it', () => {
      const zonesOf = (house: House) =>
        whereOf(house, house.floors[0]!, house.floors[0]!.rooms[0]!).zones.map(({ rect }) => rect)
      const [whole, split] = [zonesOf(round()), zonesOf(round([first![0], 3]))]
      expect(split).toEqual(whole)
      expect(whole[0]![2]).toBeCloseTo(first![0] - 0.05, 1)
    })
  })

  test('a thing can look at the garden, and at a room upstairs', async () => {
    const outline: P2[] = [[-6, 1], [-2, 1], [-2, 3], [-6, 3]] // prettier-ignore
    const house = plain()
    house.scene.zones = [{ id: 'garden', name: 'Rose bed', outline, surface: 'grass' }]
    house.floors.push({ ...houseOf('usual', { id: 'above', name: 'Attic' }).floors[0]!, id: 'first', walls: [] })
    for (const facing of ['garden', 'Rose bed', 'above', 'Attic']) {
      const text = `export default () => ({ things: [thing('a', { from: 'sofa', place: { center: true, facing: '${facing}' } })] })`
      const { house: full, problems } = await fillProps(house, { 'plain.room.ts': text })
      expect(messages(problems)).toEqual([])
      expect(one(full, 'a')).toBeDefined()
      if (/garden|bed/.test(facing)) expect(one(full, 'a')!.rotation).toBeCloseTo(270, 0)
    }
  })

  test('is made again when there was no time for a piece in it', async () => {
    const files = {
      'plain.room.ts': `export default () => ({ things: [thing('a', { from: 'my.prop.ts', place: { center: true } })] })`,
    }
    const box = `export default () => ({ parts: [part('box', { shape: 'box', surface: 'wood', size: [1, 0.4, 1], at: [0, 0, 0] })] })`
    let wait = 1100
    const read = async (name: string) => {
      if (name !== 'my.prop.ts') return null
      await Bun.sleep(wait)
      return box
    }
    // The room has run by then, for the piece in it nothing is left.
    const first = await fillProps(plain(), files, { read, timeout: 1000 })
    expect(namesIn(first.house)).toEqual([])
    wait = 0
    const again = await fillProps(plain(), files, { read, before: first })
    expect(namesIn(again.house)).toEqual(['a'])
  })

  test('is made anew when the file of a piece in it is another one', async () => {
    const shelf = (width: number) =>
      `export default () => ({ name: 'Box', parts: [part('box', { shape: 'box', surface: 'wood', size: [${width}, 0.4, 1], at: [0, 0, 0.5] })] })`
    const room = `export default () => ({ things: [thing('a', { from: 'my.prop.ts', place: { against: 'east' } })] })`
    const files = (width: number): Files => ({ 'plain.room.ts': room, 'my.prop.ts': shelf(width) })
    const first = await fillProps(plain(), files(1))
    expect(first.problems).toEqual([])
    const again = await fillProps(plain(), files(4), { before: first })
    const anew = await fillProps(plain(), files(4))
    expect(again.house.objects).toEqual(anew.house.objects)
    expect(again.house.objects).not.toEqual(first.house.objects)
  })

  test('the one in docs/rooms.md furnishes a room', async () => {
    const [, text] = /```ts\n([^]*?)```/.exec(readFileSync(resolve(import.meta.dir, '../docs/rooms.md'), 'utf8'))!
    const { problems, controls, house } = await checkRoom(text!, { seed: 4, options: { seats: 4 } })
    expect(problems).toEqual([])
    expect(controls.map(({ name }) => name)).toEqual(['seats', 'fabric'])
    expect(namesIn(house, 'room')).toEqual(expect.arrayContaining(['sofa', 'table', 'rug']))
  })

  test('a warning about its walls is at the name of its file, one about walls of its own at them', async () => {
    const about = async (gives: string, walls: string) => {
      const files = {
        'plain.room.ts': `export default () => ({ things: [thing('a', { from: 'plant', place: { center: true } })]${gives} })`,
      }
      const house = plain({ walls })
      const { of } = await fillProps(house, files)
      return checkHouse(house, { files, props: of }).map(({ id, field }) => [id, field])
    }
    expect(await about('', '#ffffff')).toEqual([])
    expect(await about(", walls: 'stuff'", '#ffffff')).toEqual([['living', 'from']])
    expect(await about(", floor: 'planks'", 'stuff')).toEqual([['living', 'walls']])
  })

  test('a room without a file for it says which ones there are', async () => {
    const [message] = await wrongWith(houseOf('usual', { from: 'cellar' }))
    expect(message).toContain('room "living"')
    expect(message).toContain('"cellar"')
    expect(filesOf(plain())).toEqual([expect.objectContaining({ name: 'plain.room.ts', kind: 'room' })])
    expect(validateHouse(houseOf('usual', { seed: 3 }))[0]).toContain('from')
  })
})

test('a door that something stands before counts as shut, and the others go on', () => {
  const house = houseOf('two doors', {})
  const [floor] = house.floors
  const ways = new Ways(floor!, floor!.rooms[0]!)
  const wardrobe = (id: string, position: P2, rotation: number): HouseObject => ({
    id,
    type: 'wardrobe',
    floor: 'ground',
    position,
    rotation,
  })
  const [first] = doorsOf(floor!, roomFaces(floor!, floor!.rooms[0]!))
  const { at, face } = first!
  const before = [wardrobe('before', [at[0] + face.out[0] * 0.4, at[1] + face.out[1] * 0.4], 0)]
  expect(ways.leaves([], before[0]!)).toBe(false)
  // With that one there anyway, another may still not shut one of the rest.
  const others = doorsOf(floor!, roomFaces(floor!, floor!.rooms[0]!)).slice(1)
  for (const { at, face } of others)
    expect(ways.leaves(before, wardrobe('more', [at[0] + face.out[0] * 0.4, at[1] + face.out[1] * 0.4], 0))).toBe(false)
  expect(ways.leaves(before, wardrobe('free', [4, 0.4], 180))).toBe(true)
})

describe('changes by hand', () => {
  test('restyling one sofa leaves the room in charge of all its other furniture', async () => {
    const house = houseOf('usual', { from: 'living', seed: 1 })
    const color = '#b3261e'
    const result = await restyleObject(house, 'living.sofa', { color })
    expect(result.house.objects).toEqual([])
    expect(result.house.floors[0]!.rooms[0]!.changes).toEqual({ sofa: { options: { fabric: color } } })
    const fresh = await fillProps(result.house, {})
    const sofa = fresh.house.objects.find((one) => one.id === 'living.sofa')!
    expect(result.of(sofa)!.parts).toEqual(sofa.parts)
    expect(sofa.parts!.some((p) => p.surface?.includes(color))).toBe(true)
  })

  test('reach the things by their names, and say so when one is gone', async () => {
    const changes: Changes = {
      sofa: { options: { width: 1.5 }, position: [2, 2] },
      lamp: 'none',
      throne: { rotation: 5 },
    }
    const house = plain({ changes })
    const { house: full, problems } = await fillProps(house, FILES)
    expect(one(full, 'sofa')).toMatchObject({ position: [2, 2], options: { width: 1.5 } })
    expect(one(full, 'lamp')).toBeUndefined()
    expect(messages(problems)).toEqual([expect.stringContaining('room "living": changes "throne"')])
  })

  test('edits of a thing in a room are kept in the changes of the room', async () => {
    const house = plain()
    const read = (name: string) => FILES[name] ?? null
    const move = await editWithProps(house, [{ op: 'set', id: 'living.table', position: [2.5, 2] }], read)
    expect(move.house.objects).toEqual([])
    expect(move.house.floors[0]!.rooms[0]!.changes).toEqual({ table: { position: [2.5, 2] } })
    expect(move.changed).toContain('living')
    const gone = await editWithProps(move.house, [{ op: 'remove', id: 'living.lamp' }], read, { before: move })
    expect(gone.house.floors[0]!.rooms[0]!.changes).toEqual({ table: { position: [2.5, 2] }, lamp: 'none' })
    const { house: full } = await fillProps(gone.house, FILES)
    expect(namesIn(full)).toEqual(['sofa', 'table'])
    expect(one(full, 'table')!.position).toEqual([2.5, 2])
    // Beside one of them something new finds its place.
    const next = await editWithProps(
      gone.house,
      [{ op: 'add', id: 'cat', type: 'cat', place: { on: 'living.sofa' } }],
      read,
    )
    expect(next.house.objects.map(({ id }) => id)).toEqual(['cat'])
    expect(next.house.objects[0]!).toMatchObject({ stands: 'living.sofa' })
    const { house: seen } = await fillProps(next.house, FILES)
    expect(
      liftOf(
        seen,
        seen.objects.find(({ id }) => id === 'cat')!,
      ),
    ).toBeGreaterThan(0.2)
    expect(next.house.floors[0]!.rooms[0]!.changes).toEqual(gone.house.floors[0]!.rooms[0]!.changes)
  })

  test('a later edit takes the place of the one before, and one back to what it was leaves none', async () => {
    const read = (name: string) => FILES[name] ?? null
    const set = async (house: House, id: string, fields: object) => {
      const next = await editWithProps(house, [{ op: 'set', id: `living.${id}`, ...fields }], read)
      return { house: next.house, changes: next.house.floors[0]!.rooms[0]!.changes }
    }
    const cloth = await set(plain(), 'sofa', { options: { width: 2, cloth: 'velvet' } })
    expect(cloth.changes).toEqual({ sofa: { options: { cloth: 'velvet' } } })
    expect((await set(cloth.house, 'sofa', { options: { width: 2 } })).changes).toBeUndefined()

    const other = await set(cloth.house, 'sofa', { from: 'armchair' })
    expect(other.changes!.sofa).toMatchObject({ from: 'armchair' })
    expect(other.changes!.sofa).not.toHaveProperty('options')
    const wide = await set(plain(), 'sofa', { from: 'bench', options: { width: 2 } })
    expect(wide.changes!.sofa).toMatchObject({ from: 'bench', options: { width: 2 } })
    expect(await wrongWith(other.house, FILES)).toEqual([])
  })

  test('what is wrong elsewhere in the house is not the fault of a change', async () => {
    const house = plain({ changes: { table: { position: [2.5, 2] } } })
    house.floors[0]!.walls[0]!.thickness = -1
    const { problems } = await fillProps(house, FILES)
    expect(messages(problems).filter((message) => message.includes('changes "table"'))).toEqual([])
  })
})

test('an agent has a room furnish itself, and then changes a thing in it', async () => {
  const store = new HouseStore({ original: houseOf('usual', {}) })
  const run = createTools(store, undefined, { props: () => null }).find(({ name }) => name === 'run')!
  const code = async (text: string) => JSON.stringify(await run.handler({ label: 'room', code: text }))
  expect(await code(`set('living', { from: 'living', seed: 1 })`)).not.toContain('rror')
  expect(await code(`return house.get('living.sofa').from`)).toContain('sofa')
  await code(`set('living.sofa', { options: { cloth: 'velvet' } })\nremove('living.floorlamp')`)
  expect(store.house.objects).toEqual([])
  expect(store.house.floors[0]!.rooms[0]).toMatchObject({
    from: 'living',
    seed: 1,
    changes: { sofa: { options: { cloth: 'velvet' } }, floorlamp: 'none' },
  })
})

test('the first room that furnishes itself has its things in the same program', async () => {
  const store = new HouseStore({ original: houseOf('usual', {}) })
  const run = createTools(store, undefined, { props: () => null }).find(({ name }) => name === 'run')!
  const text = JSON.stringify(
    await run.handler({
      label: 'room',
      code: `const id = split('living', { side: 'east', size: 2.4, from: 'study', door: false }); return house.get(id).objects.length > 1 ? 'full' : 'empty'`,
    }),
  )
  expect(text).toContain('full')
})

/** Two rooms beside each other, "a" and "b", or as many as `count`; each with a sofa, a lamp and a socket. */
const PLUGS = `export default (where) => ({ things: [
  thing('lamp', { from: 'floorlamp', place: { against: 'north' } }),
  thing('sofa', { from: 'sofa', place: { against: where.things.some(({ id, at }) => id === 'cat' && at[0] > where.zones[0].rect[0] + 2.5) ? 'west' : 'east' } }),
  thing('socket', { type: 'socket', size: [0.1, 0.1, 0.1], place: { against: 'south' } }),
] })`
function rowOf(count: number, more: Partial<House> = {}, gap = 0): House {
  const rooms = Array.from({ length: count }, (_, i) => ({
    id: String.fromCharCode(97 + i),
    name: 'Room',
    outline: box(5, 4.2).map(([x, y]): P2 => [x + i * (5 + gap), y]),
    floor: 'planks',
    walls: '#ffffff',
    from: 'plain.room.ts',
  }))
  const walls = rooms.flatMap(({ id, outline }) =>
    outline.map((from, i) => {
      const to = outline[(i + 1) % 4]!
      return { id: `${id}-wall-${i}`, from, to, thickness: 0.1, exterior: false, openings: [] }
    }),
  )
  return { ...bench(), floors: [{ id: 'ground', name: 'Ground', height: 2.6, walls, rooms }], ...more }
}

describe('what applyOps takes is the same once it was written and filled again', () => {
  const files = { 'plain.room.ts': PLUGS }
  const wall: HouseObject = { id: 's1', type: 'socket', floor: 'ground', position: [2, 4.14], rotation: 0 }
  const house = rowOf(2, { objects: [wall], circuits: [{ id: 'c1', name: 'Rooms', fuse: 16, wire: 1.5 }] })
  const round = async (ops: object[], from = house) => {
    const { of } = await fillProps(from, files)
    const { house: next } = applyOps(from, ops, undefined, { props: of })
    const again = await fillProps(JSON.parse(JSON.stringify(next)), files)
    const get = (id: string) => again.house.objects.filter((object) => object.id === id)
    return { next, problems: messages(again.problems), get }
  }

  test.each([
    ['a socket of the house', { outlet: 's1' }],
    ['a circuit', { circuit: 'c1' }],
    ['a socket of its own room', { outlet: 'a.socket' }],
    ['one of the next room', { outlet: 'b.socket' }],
    ['one of the next room, as another piece', { outlet: 'b.socket', from: 'tablelamp', position: [2, 2] }],
  ])('a lamp at %s', async (_, fields) => {
    const { next, problems, get } = await round([{ op: 'set', id: 'a.lamp', ...fields }])
    expect(problems).toEqual([])
    expect(next.floors[0]!.rooms[0]!.changes).toEqual({ lamp: fields })
    expect(get('a.lamp')).toEqual([expect.objectContaining(fields)])
    expect(get('a.lamp')[0]!.parts).toBeDefined()
  })

  test.each([{ outlet: 'b.socket' }, { circuit: 'c1' }])('%o together with a place', async (fields) => {
    const place = { next_to: 'a.sofa', side: 'right' }
    const { next, problems, get } = await round([{ op: 'set', id: 'a.lamp', place, ...fields }])
    const { lamp } = next.floors[0]!.rooms[0]!.changes!
    expect(problems).toEqual([])
    expect(lamp).toMatchObject(fields)
    // From the middle of the north wall to the east end of the south one, on the other side of the sofa.
    const [x, y] = (lamp as unknown as HouseObject).position
    expect([x > 4, y < 1]).toEqual([true, true])
    expect(get('a.lamp')).toEqual([expect.objectContaining(lamp as object)])
  })

  test('a lamp at what another change makes a socket', async () => {
    const socket = { op: 'set', id: 'a.sofa', type: 'socket' }
    const { problems, get } = await round([socket, { op: 'set', id: 'a.lamp', outlet: 'a.sofa' }])
    expect(problems).toEqual([])
    expect(get('a.lamp')).toEqual([expect.objectContaining({ outlet: 'a.sofa' })])
    // From the next room, too: there the change is not looked at by itself.
    const far = await round([socket, { op: 'set', id: 'b.lamp', outlet: 'a.sofa' }])
    expect(far.problems).toEqual([])
    expect(far.get('b.lamp')).toEqual([expect.objectContaining({ outlet: 'a.sofa' })])
    // Also when the lamp is called "1": an object has such names first.
    const numbered = { 'plain.room.ts': PLUGS.replace("thing('lamp'", "thing('1'") }
    const changes: Changes = { sofa: { type: 'socket' }, 1: { outlet: 'a.sofa' } }
    const own = structuredClone(house)
    own.floors[0]!.rooms[0]!.changes = changes
    const { house: full, problems: wrong } = await fillProps(own, numbered)
    expect(messages(wrong)).toEqual([])
    expect(full.objects.find(({ id }) => id === 'a.1')).toMatchObject({ outlet: 'a.sofa' })
  })

  test('a socket that a room makes is one for the written house, too', async () => {
    const lamp: HouseObject = { id: 'lamp', type: 'floorlamp', floor: 'ground', position: [2.5, 2], rotation: 0 }
    const own = { ...house, objects: [wall, lamp] }
    const { next } = await round([{ op: 'set', id: 'lamp', outlet: 'b.socket' }], own)
    expect(validateHouse(next)).toEqual([])
    expect(applyOps(next, [{ op: 'set', id: 's1', name: 'Mine' }]).house.objects[1]).toMatchObject({ id: 'lamp' })
    const { of } = await fillProps(own, files)
    const set = (ops: object[], from: House = own) => applyOps(from, ops, undefined, { props: of })
    expect(() => set([{ op: 'set', id: 'lamp', outlet: 'b.plug' }])).toThrow('there is no socket "b.plug"')
    expect(() => set([{ op: 'set', id: 'lamp', outlet: 'b.lamp' }])).toThrow('outlet must be the id of a socket')
    // One that is gone since then is no reason to refuse another edit.
    const old = { ...own, objects: [wall, { ...lamp, outlet: 'b.plug' }] }
    expect(set([{ op: 'set', id: 's1', name: 'Mine' }], old).house.objects[1]!.outlet).toBe('b.plug')
    // Without its things a room has no socket any more.
    const wired = applyOps(next, [{ op: 'set', id: 'a.lamp', outlet: 'b.socket' }], undefined, { props: of }).house
    for (const op of [
      { op: 'set', id: 'b', from: null },
      { op: 'remove', id: 'b' },
    ]) {
      const { house: bare, changed } = set([op], wired)
      expect([bare.objects[1]!.outlet, bare.floors[0]!.rooms[0]!.changes]).toEqual([undefined, undefined])
      expect(changed).toEqual(expect.arrayContaining(['lamp', 'a']))
      expect(validateHouse(bare)).toEqual([])
    }
    // Somebody's own that takes its id in the same edit is another one.
    const socket = { id: 'b.socket', type: 'socket', floor: 'ground', position: [4, 2] }
    const { house: mine } = set(
      [
        { op: 'remove', id: 'b.socket' },
        { op: 'add', to: 'objects', item: socket },
        { op: 'set', id: 'lamp', outlet: 'b.socket' },
        { op: 'set', id: 'b', from: null },
      ],
      wired,
    )
    expect(mine.objects.find(({ id }) => id === 'lamp')!.outlet).toBe('b.socket')
    expect(validateHouse(mine)).toEqual([])
  })

  test('one of two rooms is written down, plugged into the other one', async () => {
    const { next } = await round([{ op: 'set', id: 'a.lamp', outlet: 'b.socket' }])
    const settled = await settleRooms(next, files, { rooms: ['a'] })
    const frozen = await freezeHouse(next, files, { ids: ['a'] })
    for (const { house: one, problems } of [settled, frozen]) {
      expect(problems).toEqual([])
      expect(one.objects.find(({ id }) => id === 'a.lamp')).toMatchObject({ outlet: 'b.socket' })
      expect(validateHouse(one)).toEqual([])
    }
  })

  test('a thing may be called like something else of the house', async () => {
    const outline: P2[] = [[0, -5], [3, -5], [3, -1], [0, -1]] // prettier-ignore
    const garden = structuredClone(house)
    garden.scene.zones = [{ id: 'sofa', name: 'Bed', outline, surface: 'grass' }]
    const gone = await round([{ op: 'remove', id: 'a.sofa' }], garden)
    expect(gone.get('a.sofa')).toEqual([])
    expect(gone.problems).toEqual([])
  })

  test('a wall under the id of a thing stays, and the house can be changed', async () => {
    const own = structuredClone(house)
    own.floors[0]!.walls[0]!.id = 'a.sofa'
    const { next, problems, get } = await round([{ op: 'set', id: 's1', name: 'Mine' }], own)
    expect(validateHouse(next)).toEqual([])
    expect(get('a.sofa')).toEqual([])
    expect(problems).toEqual([expect.stringContaining('makes a "sofa" that is left out')])
  })

  test('a socket that is gone is told, and the house can still be changed', async () => {
    const { next } = await round([{ op: 'set', id: 'a.lamp', outlet: 'b.socket' }])
    next.floors[0]!.rooms[1]!.changes = { socket: 'none' }
    const { problems } = await round([{ op: 'set', id: 's1', name: 'Mine' }], next)
    expect(problems).toEqual([expect.stringContaining('outlet must be the id of a socket')])
  })

  test('what somebody wrote under the id of a thing of the room stays, and that is told', async () => {
    const cat: HouseObject = { id: 'a.sofa', type: 'cat', floor: 'ground', position: [2.5, 2], rotation: 0 }
    const mine = { ...house, objects: [wall, cat] }
    for (const op of [
      { op: 'set', id: 's1', name: 'Mine' },
      { op: 'set', id: 'a.sofa', name: 'Mine' },
    ]) {
      const { next, problems, get } = await round([op], mine)
      expect(next.objects.map(({ id }) => id)).toEqual(['s1', 'a.sofa'])
      expect(get('a.sofa')).toEqual([expect.objectContaining({ type: 'cat' })])
      expect(problems).toEqual([expect.stringContaining('makes a "sofa" that is left out')])
      expect(validateHouse((await settleRooms(next, files)).house)).toEqual([])
    }
  })

  test.each([
    ['of a thing that was taken away', []],
    ['in a room that nothing furnishes any more', [{ op: 'set', id: 'a', from: null }]],
  ])('a new object may have the id %s', async (_, more) => {
    const cat = { op: 'add', id: 'a.sofa', type: 'cat', position: [2.5, 2], floor: 'ground' }
    const { next, problems, get } = await round([{ op: 'remove', id: 'a.sofa' }, ...more, cat])
    expect(next.objects.map(({ id }) => id)).toEqual(['s1', 'a.sofa'])
    expect(get('a.sofa')).toEqual([expect.objectContaining({ type: 'cat', position: [2.5, 2] })])
    expect(problems).toEqual([])
  })

  // Each time the cat is there the sofa goes to the other side: beside which of them?
  test.each([
    [2, 0],
    [26, 3],
  ])(
    'ops see the things of %d rooms where they were, and come to an end',
    async (count, gap) => {
      const long = rowOf(count, {}, gap)
      const last = long.floors[0]!.rooms.at(-1)!.id
      const before = (await fillProps(long, files)).house.objects.find(({ id }) => id === `${last}.sofa`)!
      const cat = { op: 'add', id: 'cat', type: 'cat', place: { next_to: `${last}.sofa`, side: 'front' } }
      const { house: next } = await editWithProps(long, [cat], (name) => files[name as keyof typeof files] ?? null)
      const [there] = next.objects
      expect(before.position[0] - there!.position[0]).toBeGreaterThan(0.3)
      expect(before.position[0] - there!.position[0]).toBeLessThan(2)
    },
    20_000,
  )

  test('a host whose piece is another one each time hears that, and is not kept waiting', async () => {
    let size = 1
    const findPiece = () => ({ type: 'table', size: [(size += 0.01), 0.4, 0.4] as [number, number, number] })
    const add = { op: 'add', to: 'objects', type: 'mine', place: { room: 'a', center: true } }
    const edit = editWithProps(house, [add], (name) => files[name as keyof typeof files] ?? null, { findPiece })
    await expect(edit).rejects.toThrow('nothing was changed')
  })
})

describe('filled again with what is known from before, a room is as from scratch', () => {
  const text = `export default (where) => ({ things: [
    thing('sofa', { from: 'sofa', place: { against: 'west' } }),
    thing('shelf', { from: 'shelf', place: [{ against: 'north' }, { against: 'south' }] }),
  ], walls: where.name === 'Salon' ? '#ff0000' : '#00ff00' })`
  const files = { 'plain.room.ts': text }
  const crateAt = (x: number): Partial<House> => ({
    objects: [{ id: 'crate', type: 'wardrobe', size: [3.6, 1.2, 1], floor: 'ground', position: [x, 2.1], rotation: 0 }],
  })
  const roofAt = (eaves: number): Partial<House> => ({
    roofs: [
      { id: 'roof', type: 'flat', rect: [-1, -1, 6, 6], eaves, pitch: 0, overhang: 0, surface: 'tiles', items: [] },
    ],
  })
  const [upstairs] = houseOf('usual', { id: 'above' }).floors
  const under = (rooms: Room[]) =>
    plain({}, { ...roofAt(1.2), floors: [...plain().floors, { ...upstairs!, id: 'first', walls: [], rooms }] })

  test.each([
    ['another name', plain({ name: 'Salon' }), plain()],
    ['something beside the room that reaches into it', plain({}, crateAt(-3)), plain({}, crateAt(-1.5))],
    ['a lower roof', plain({}, roofAt(4)), plain({}, roofAt(1.2))],
    ['no room above it, only a low roof', under(upstairs!.rooms), under([])],
  ])('%s', async (_, one, other) => {
    const [first, second] = [await fillProps(one, files), await fillProps(other, files)]
    expect(first.house).not.toEqual(second.house)
    const things = ({ house }: Props) => [house.objects, house.floors[0]!.rooms]
    expect(things(await fillProps(other, files, { before: first }))).toEqual(things(second))
    expect(things(await fillProps(one, files, { before: second }))).toEqual(things(first))
  })
})

describe('as data', () => {
  const same = (house: House) =>
    house.objects.map(({ id, position, rotation, parts }) => ({ id, position, rotation, parts: parts?.length }))

  test('settled its things are written down, frozen their parts as well; both look as before', async () => {
    const house = plain({ changes: { sofa: { rotation: 80 } }, look: { values: { accent: '#ffcc00' } } })
    const { house: full } = await fillProps(house, FILES)
    const settled = await settleRooms(house, FILES)
    expect(settled.problems).toEqual([])
    expect(validateHouse(settled.house)).toEqual([])
    expect(settled.house.floors[0]!.rooms[0]).not.toHaveProperty('from')
    expect(settled.house.objects.map(({ from }) => from)).toEqual(['sofa', 'coffeetable', 'floorlamp'])
    expect(same((await fillProps(settled.house, FILES)).house)).toEqual(same(full))

    expect(() => packHouse({ name: 'x', house, original: house })).toThrow('freezeHouse')
    const frozen = await freezeHouse(house, FILES)
    expect(frozen.problems).toEqual([])
    expect(validateHouse(frozen.house)).toEqual([])
    expect(same(frozen.house)).toEqual(same(full))
    expect(filesOf(frozen.house)).toEqual([])
    packHouse({ name: 'x', house: frozen.house, original: frozen.house })
  })

  test('a room that can not be furnished stays as it is', async () => {
    const house = plain()
    const { house: next, problems } = await settleRooms(house, { 'plain.room.ts': 'export default 7' })
    expect(next).toEqual(house)
    expect(problems).toHaveLength(1)
  })

  test('a thing in a room that can not be made is told when all of it is frozen', async () => {
    const { house, problems } = await freezeHouse(plain({ changes: { sofa: { from: 'throne.prop.ts' } } }), FILES)
    expect(messages(problems)).toEqual(['object "living.sofa": the file "throne.prop.ts" is missing'])
    expect(one(house, 'sofa')).toMatchObject({ from: 'throne.prop.ts' })
  })

  test('without a program nothing is edited in a room', () => {
    const house = plain()
    expect(() => applyOps(house, [{ op: 'remove', id: 'living.sofa' }])).toThrow('living.sofa')
  })
})

test('old room ids still take changes and seats still put eyes at sitting height', async () => {
  const home = houseOf('usual', {
    id: 'one',
    from: 'bath',
    options: { wash: 'both' },
    changes: { tub: { name: 'Soak' }, washer: { options: { dryer: true } }, basin: { options: { basins: 2 } } },
  })
  const { house, problems } = await fillProps(home, {})
  expect(problems).toEqual([])
  const get = (id: string) => house.objects.find((one) => one.id === 'one.' + id)!
  expect(get('tub')).toMatchObject({ name: 'Soak', from: 'bathtub' })
  expect(objectSize(get('basin'))[0]).toBe(1.4)
  expect(objectSize(get('washer'))[2]).toBe(1.7)
  for (const [id, type] of Object.entries({ tub: 'bathtub', toilet: 'toilet', shower: 'shower' })) {
    const object = get(id)
    expect(object.as).toBe(type)
    expect(eyesAt(house, object)).toBe(eyesAt(house, { ...object, type, as: undefined }))
  }
  const settled = await settleRooms(home, {})
  expect(settled.house.objects.some((object) => object.as !== undefined)).toBe(false)
})

test('what is taken away from a thing of a room by hand is saved so that it can be read again', async () => {
  const home = blankHouse('Home', { floor: 'Ground', room: 'Living' })
  home.floors[0]!.rooms[0]!.from = 'living'
  const box = { parts: [{ name: 'top', shape: 'box', size: [1, 1, 1], surface: 'wood' }] }
  for (const item of [{ options: null }, box]) {
    const { house } = await editWithProps(home, [{ op: 'set', id: 'room-1.coffeetable', item }], async () => undefined)
    expect(validateHouse(house)).toEqual([])
    const table = (await fillProps(house, {})).house.objects.find(({ id }) => id === 'room-1.coffeetable')!
    expect(table.options).toBeUndefined()
    if ('parts' in item) expect(table).toMatchObject({ type: 'custom', ...box })
  }
})

test('nothing is plugged into a socket that a room without things does not have', async () => {
  const home = blankHouse('Home', { floor: 'Ground', room: 'Room' })
  Object.assign(home.floors[0]!.rooms[0]!, { from: 'one.room.ts', changes: { plant: 'none' } })
  home.objects = [{ id: 'lamp', type: 'floorlamp', floor: 'ground', rotation: 0, position: [5, 5] }]
  const file = "export default () => ({ things: [thing('plant', { type: 'plant', place: { against: 'north' } })] })"
  const plug = editWithProps(home, [{ op: 'set', id: 'lamp', outlet: 'room-1.typo' }], async () => file)
  await expect(plug).rejects.toThrow('there is no socket "room-1.typo"')
})

test('a socket that the same edit brings back or takes away in a room counts as it is after that', async () => {
  const home = blankHouse('Home', { floor: 'Ground', room: 'Room' })
  home.floors[0]!.rooms[0]!.from = 'one.room.ts'
  home.objects = [{ id: 'lamp', type: 'floorlamp', floor: 'ground', rotation: 0, position: [5, 5] }]
  const file =
    "export default () => ({ things: [thing('jack', { type: 'socket', size: [0.1, 0.1, 0.1], place: { against: 'north' } })] })"
  const plug = { op: 'set', id: 'lamp', outlet: 'room-1.jack' }
  const edit = (changes: unknown, on = home) => editWithProps(on, [{ op: 'set', id: 'room-1', item: { changes } }, plug], async () => file) // prettier-ignore
  await expect(edit({ jack: 'none' })).rejects.toThrow('there is no socket "room-1.jack"')
  const without = structuredClone(home)
  without.floors[0]!.rooms[0]!.changes = { jack: 'none' }
  expect((await edit(null, without)).house.objects[0]).toMatchObject({ outlet: 'room-1.jack' })
})

test('who is plugged into a socket that a room no longer makes hears so', async () => {
  const lamp: HouseObject = {
    ...{ id: 'lamp', type: 'floorlamp', floor: 'ground', position: [2.5, 2], rotation: 0 },
    outlet: 'a.socket',
  }
  const house = rowOf(1, { objects: [lamp] })
  const told = async (text: string, from = house) => {
    const { problems, of } = await fillProps(from, { 'plain.room.ts': text })
    expect(checkHouse(from, { props: of }).filter(({ message }) => message.includes('socket "a.')).length).toBe(
      messages(problems).filter((one) => one.includes('socket "a.')).length,
    )
    return problems.filter(({ message }) => message.includes('no socket'))
  }
  expect(await told(PLUGS)).toEqual([])
  const without = PLUGS.replace(/ {2}thing\('socket'.*\n/, '')
  expect(await told(without)).toMatchObject([
    { severity: 'warning', id: 'lamp', path: ['objects', 0, 'outlet'], message: expect.stringContaining('"a.socket"') },
  ])
  // The ids of two rooms may begin alike.
  const two = rowOf(2, { objects: [{ ...lamp, outlet: 'a.b.socket' }] })
  two.floors[0]!.rooms[1]!.id = 'a.b'
  expect(await told(PLUGS, two)).toEqual([])
  expect(await told(without, two)).toMatchObject([{ message: expect.stringContaining('the room "a.b"') }])
  // Taken away by hand it is gone as well. A file that fails says that, and nothing about sockets.
  const own = structuredClone(house)
  own.floors[0]!.rooms[0]!.changes = { socket: 'none' }
  expect(await told(PLUGS, own)).toHaveLength(1)
  expect(await told('export default () => { throw new Error("no") }')).toEqual([])
})
